export const prerender = false;

// ListenBrainz public API: no token needed to read a user's listens.
const LB = "https://api.listenbrainz.org/1/user";

type Listen = {
  playing_now?: boolean;
  track_metadata?: {
    track_name?: string;
    artist_name?: string;
    additional_info?: { origin_url?: string };
    mbid_mapping?: { caa_id?: number; caa_release_mbid?: string };
  };
};

// YouTube Music tracks are centered in a 16:9 thumbnail with side bars; the UI
// crops to a square (object-cover), which leaves just the album art.
function youtubeThumbnail(originUrl?: string): string {
  if (!originUrl) return "";
  try {
    const url = new URL(originUrl);
    const isYouTube = url.hostname === "youtube.com" || url.hostname.endsWith(".youtube.com");
    const id = url.searchParams.get("v");
    return isYouTube && id && /^[\w-]{11}$/.test(id) ? `https://i.ytimg.com/vi/${id}/hq720.jpg` : "";
  } catch {
    return "";
  }
}

async function fetchListens(path: string): Promise<Listen[]> {
  const res = await fetch(`${LB}/${path}`, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`ListenBrainz ${path} responded ${res.status}`);
  const json: any = await res.json();
  return json?.payload?.listens ?? [];
}

const NOTHING = { track: "Nothing playing", artist: "", image: "", isPlaying: false };

export async function GET({ locals }: { locals: App.Locals }) {
  const username = locals.runtime.env.LISTENBRAINZ_USERNAME;
  if (!username) {
    console.error("LISTENBRAINZ_USERNAME is not set");
    return Response.json(NOTHING);
  }
  const user = encodeURIComponent(username);

  try {
    // currently playing first, otherwise fall back to the most recent listen
    let [listen] = await fetchListens(`${user}/playing-now`);
    let isPlaying = !!listen;
    if (!listen) [listen] = await fetchListens(`${user}/listens?count=1`);
    if (!listen?.track_metadata?.track_name) return Response.json(NOTHING);

    const meta = listen.track_metadata;
    const { caa_id, caa_release_mbid } = meta.mbid_mapping ?? {};
    // Prefer the Cover Art Archive (only from ids ListenBrainz has confirmed exist).
    // "Playing now" entries aren't matched yet, so fall back to the YouTube thumbnail.
    const image = caa_id && caa_release_mbid
      ? `https://coverartarchive.org/release/${caa_release_mbid}/${caa_id}-250.jpg`
      : youtubeThumbnail(meta.additional_info?.origin_url);

    return Response.json({
      track: meta.track_name,
      artist: meta.artist_name || "",
      isPlaying,
      image,
    });
  } catch (err) {
    console.error("lastplayed failed:", err);
    return Response.json(NOTHING);
  }
}
