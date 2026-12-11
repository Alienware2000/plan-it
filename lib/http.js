// Tiny helpers shared by the API routes.

export function json(data, status = 200) {
  return Response.json(data, { status });
}

export function problem(message, status = 400) {
  return Response.json({ error: message }, { status });
}

// Reads a JSON body; returns {} if there is none or it is not JSON.
export async function readBody(request) {
  try {
    return (await request.json()) || {};
  } catch {
    return {};
  }
}
