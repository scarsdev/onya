interface RpcOptions {
  accessToken?: string;
  serviceRole?: boolean;
}

function requiredEnvironment(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

export async function callRpc<T>(
  functionName: string,
  body: Record<string, unknown>,
  options: RpcOptions = {},
): Promise<T> {
  const supabaseUrl = requiredEnvironment("SUPABASE_URL");
  const key = options.serviceRole
    ? requiredEnvironment("SUPABASE_SERVICE_ROLE_KEY")
    : requiredEnvironment("SUPABASE_ANON_KEY");
  const authorization = options.serviceRole
    ? `Bearer ${key}`
    : options.accessToken;

  if (!authorization) throw new Error("Authentication required");

  const response = await fetch(
    `${supabaseUrl}/rest/v1/rpc/${functionName}`,
    {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: authorization,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload.message === "string"
      ? payload.message
      : `Database request failed (${response.status})`;
    throw new Error(message);
  }

  return payload as T;
}
