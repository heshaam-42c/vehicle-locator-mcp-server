import { createRemoteJWKSet, jwtVerify, errors as joseErrors } from 'jose';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { InvalidTokenError, ServerError } from '@modelcontextprotocol/sdk/server/auth/errors.js';

const PORT = process.env.PORT || 8787;

// Public URL of this MCP server's /mcp endpoint. Used as the OAuth resource
// identifier (RFC 8707) and, unless overridden, as the expected token audience.
export const RESOURCE_URL = new URL(process.env.MCP_SERVER_URL || `http://localhost:${PORT}/mcp`);

const ISSUER = process.env.OAUTH_ISSUER || '';
const AUDIENCE = process.env.OAUTH_AUDIENCE || RESOURCE_URL.href;
const JWKS_URI = process.env.OAUTH_JWKS_URI || '';
const REQUIRED_SCOPES = (process.env.OAUTH_REQUIRED_SCOPES || '').split(/[\s,]+/).filter(Boolean);

if (!ISSUER) {
  throw new Error('OAUTH_ISSUER must be set to the authorization server that issues access tokens for this MCP server');
}

// Resolves the authorization server's JWKS: explicit OAUTH_JWKS_URI if given,
// otherwise discovered from the issuer's OIDC / RFC 8414 metadata. Cached
// after the first successful lookup; jose handles key caching and rotation.
let jwks = null;

async function getJwks() {
  if (jwks) return jwks;

  let jwksUri = JWKS_URI;
  if (!jwksUri) {
    const issuer = ISSUER.replace(/\/$/, '');
    for (const path of ['/.well-known/openid-configuration', '/.well-known/oauth-authorization-server']) {
      const res = await fetch(`${issuer}${path}`, { headers: { Accept: 'application/json' } }).catch(() => null);
      if (res?.ok) {
        jwksUri = (await res.json()).jwks_uri;
        if (jwksUri) break;
      }
    }
    if (!jwksUri) {
      throw new ServerError(`Could not discover jwks_uri for issuer ${ISSUER}; set OAUTH_JWKS_URI`);
    }
  }

  jwks = createRemoteJWKSet(new URL(jwksUri));
  return jwks;
}

const verifier = {
  async verifyAccessToken(token) {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, await getJwks(), { issuer: ISSUER, audience: AUDIENCE }));
    } catch (err) {
      if (err instanceof joseErrors.JOSEError) {
        throw new InvalidTokenError(err.message);
      }
      throw err;
    }

    // Scopes arrive as a space-delimited `scope` string (RFC 9068) or an `scp` array (Azure AD, Okta).
    const scopes = typeof payload.scope === 'string' ? payload.scope.split(' ').filter(Boolean)
      : Array.isArray(payload.scp) ? payload.scp
      : [];

    return {
      token,
      clientId: payload.client_id || payload.azp || payload.sub || '',
      scopes,
      expiresAt: payload.exp,
      resource: RESOURCE_URL,
      extra: { sub: payload.sub },
    };
  },
};

// RFC 9728 Protected Resource Metadata, so MCP clients can discover which
// authorization server to obtain a token from after receiving a 401.
export const RESOURCE_METADATA_PATH = `/.well-known/oauth-protected-resource${RESOURCE_URL.pathname === '/' ? '' : RESOURCE_URL.pathname}`;
export const RESOURCE_METADATA_URL = new URL(RESOURCE_METADATA_PATH, RESOURCE_URL).href;

export function protectedResourceMetadata(req, res) {
  res.json({
    resource: RESOURCE_URL.href,
    authorization_servers: [ISSUER],
    scopes_supported: REQUIRED_SCOPES.length ? REQUIRED_SCOPES : undefined,
    bearer_methods_supported: ['header'],
    resource_name: 'Vehicle Locator MCP Server',
  });
}

export const requireAuth = requireBearerAuth({
  verifier,
  requiredScopes: REQUIRED_SCOPES,
  resourceMetadataUrl: RESOURCE_METADATA_URL,
});

// Sessions are bound to the principal that opened them, so a leaked or
// guessed session id can't be reused under a different user's token.
export function principalOf(req) {
  return req.auth?.extra?.sub || req.auth?.clientId;
}
