// Supabase's PKCE response can include the provider's own tokens. Keep only the
// Supabase session when the SDK saves it to the browser's session cookies.
export function withoutProviderTokens(supabaseUrl: string, transport: typeof fetch = fetch): typeof fetch {
  const tokenEndpoint = new URL("/auth/v1/token", supabaseUrl);
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const response = await transport(input, init);
    if (!response.ok || url.origin !== tokenEndpoint.origin || url.pathname !== tokenEndpoint.pathname) {
      return response;
    }

    const data = await response.clone().json();
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("Invalid Auth token response.");
    }
    if (!Object.hasOwn(data, "provider_token") && !Object.hasOwn(data, "provider_refresh_token")) {
      return response;
    }

    delete data.provider_token;
    delete data.provider_refresh_token;
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");
    return Response.json(data, { status: response.status, headers });
  };
}
