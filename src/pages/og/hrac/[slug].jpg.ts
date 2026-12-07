// /og/hrac/<slug>.jpg – link-preview image of a player profile (see src/lib/share-card.ts); only
// players with a portrait get one, the others share the default team photo.
import type { APIRoute } from "astro";
import { people } from "../../../lib/people";
import { portraitPath, shareCard } from "../../../lib/share-card";

export const getStaticPaths = () => people.flatMap((person) => {
  const portrait = portraitPath(person);
  return portrait ? [{ params: { slug: person.slug }, props: { portrait } }] : [];
});

export const GET: APIRoute<{ portrait: string }> = async ({ props }) =>
  new Response(new Uint8Array(await shareCard(props.portrait)), { headers: { "Content-Type": "image/jpeg" } });

