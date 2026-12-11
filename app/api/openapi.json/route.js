// GET /api/openapi.json  describes the one public endpoint so an outside
// agent (Meta's Muse builds its connector from a spec) knows how to call it.

export async function GET(request) {
  const origin = new URL(request.url).origin;
  return Response.json({
    openapi: "3.0.3",
    info: {
      title: "Plan-It ideas API",
      version: "1.0.0",
      description:
        "Add trip ideas to a Plan-It trip. Send what a friend said or the link they shared; Plan-It turns it into one or more Activity Cards in the trip's Activity Bank.",
    },
    servers: [{ url: origin }],
    paths: {
      "/api/trips/{tripId}/ideas": {
        post: {
          operationId: "addTripIdea",
          summary: "Add an idea to a trip",
          description:
            "Turns a message into Activity Cards. One message can produce several cards. Places already in the bank are skipped and listed in already_in_bank.",
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              name: "tripId",
              in: "path",
              required: true,
              description: "The trip's id, the last part of its Plan-It link.",
              schema: { type: "string" },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["sender", "text"],
                  properties: {
                    sender: { type: "string", description: "Name of the friend who suggested the idea.", example: "Maya" },
                    text: { type: "string", description: "What they wrote, in their own words.", example: "we HAVE to do shibuya sky at sunset" },
                    link: { type: "string", description: "A TikTok, Instagram, Google Maps or other link they shared." },
                    name: { type: "string", description: "The place's name, if already known." },
                    location: { type: "string", description: "Neighbourhood or address, if already known." },
                    budget: { type: "string", enum: ["free", "$", "$$", "$$$"], description: "Price range, if already known." },
                  },
                },
              },
            },
          },
          responses: {
            201: {
              description: "The cards that were created.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      created: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            id: { type: "string" },
                            name: { type: "string" },
                            area: { type: "string", nullable: true },
                            address: { type: "string", nullable: true },
                            category: { type: "string" },
                            budget: { type: "string", nullable: true },
                            duration_min: { type: "integer" },
                            verified: { type: "boolean", description: "True when Google Places confirmed the place." },
                          },
                        },
                      },
                      already_in_bank: { type: "array", items: { type: "string" } },
                    },
                  },
                },
              },
            },
            400: { description: "The request is missing something." },
            401: { description: "Missing or wrong bearer token." },
            404: { description: "No trip has that id." },
          },
        },
      },
    },
    components: {
      securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } },
    },
  });
}
