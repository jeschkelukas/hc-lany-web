// /og/zapas/<slug>.jpg – link-preview image of a match detail (see src/lib/match-card.ts), shared by
// the Czech and the English page of the game.
import type { APIRoute } from "astro";
import { detailMatches } from "../../../lib/matches";
import { matchCard } from "../../../lib/match-card";
import type { MatchView } from "../../../lib/model";

export const getStaticPaths = () => detailMatches.map((match) => ({ params: { slug: match.slug! }, props: { match } }));

export const GET: APIRoute<{ match: MatchView }> = async ({ props }) =>
  new Response(new Uint8Array(await matchCard(props.match)), { headers: { "Content-Type": "image/jpeg" } });
