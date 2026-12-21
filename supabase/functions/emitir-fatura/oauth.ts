// OAuth2 / OpenID Connect da DNRE (Keycloak, realm "taxpayers").
// Config: https://iam.efatura.cv/auth/realms/taxpayers/.well-known/openid-configuration
// Fluxo suportado: Authorization Code + PKCE (consentimento do contribuinte).
//
// Para um backend que emite automaticamente: faz-se o consentimento UMA VEZ para obter um
// refresh_token (scope offline_access); depois o servidor troca o refresh_token por um
// access_token a cada emissão. O refresh_token fica guardado como secret.
//
// Secrets necessários (Supabase): EFATURA_CLIENT_ID, EFATURA_REFRESH_TOKEN,
// e opcionalmente EFATURA_CLIENT_SECRET (se o cliente for confidencial).

const REALM_BASE = "https://iam.efatura.cv/auth/realms/taxpayers";
const TOKEN_ENDPOINT = `${REALM_BASE}/protocol/openid-connect/token`;
const AUTH_ENDPOINT = `${REALM_BASE}/protocol/openid-connect/auth`;

export const EFATURA_SCOPES = [
  "openid",
  "offline_access",
  "cv_ef_dfe_create",
  "cv_ef_led_read",
].join(" ");

// Troca o refresh_token guardado por um access_token válido.
export async function getAccessToken(opts: {
  clientId: string;
  refreshToken: string;
  clientSecret?: string;
}): Promise<string> {
  const body = new URLSearchParams();
  body.set("grant_type", "refresh_token");
  body.set("client_id", opts.clientId);
  body.set("refresh_token", opts.refreshToken);
  if (opts.clientSecret) body.set("client_secret", opts.clientSecret);

  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`OAUTH_TOKEN_FALHOU (${res.status}): ${txt.slice(0, 300)}`);
  }
  const json = await res.json();
  if (!json.access_token) throw new Error("OAUTH_SEM_ACCESS_TOKEN");
  return json.access_token as string;
}

// ---- Apoio ao consentimento inicial (executado UMA VEZ, fora da Edge Function) ----
// Gera a URL de autorização (Authorization Code + PKCE). Abre-se no browser, o contribuinte
// consente, e o code devolvido troca-se por tokens com exchangeCode().

export function buildAuthorizationUrl(opts: {
  clientId: string;
  redirectUri: string;
  codeChallenge: string; // S256 do code_verifier
  state?: string;
}): string {
  const p = new URLSearchParams({
    response_type: "code",
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    scope: EFATURA_SCOPES,
    code_challenge: opts.codeChallenge,
    code_challenge_method: "S256",
  });
  if (opts.state) p.set("state", opts.state);
  return `${AUTH_ENDPOINT}?${p.toString()}`;
}

export async function exchangeCode(opts: {
  clientId: string;
  code: string;
  redirectUri: string;
  codeVerifier: string;
  clientSecret?: string;
}): Promise<{ access_token: string; refresh_token: string }> {
  const body = new URLSearchParams();
  body.set("grant_type", "authorization_code");
  body.set("client_id", opts.clientId);
  body.set("code", opts.code);
  body.set("redirect_uri", opts.redirectUri);
  body.set("code_verifier", opts.codeVerifier);
  if (opts.clientSecret) body.set("client_secret", opts.clientSecret);

  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`OAUTH_CODE_FALHOU (${res.status}): ${txt.slice(0, 300)}`);
  }
  const json = await res.json();
  return { access_token: json.access_token, refresh_token: json.refresh_token };
}
