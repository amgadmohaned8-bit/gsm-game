// The stadium models, with their content hash in the filename.
//
// A stable path like /stadium-hd.glb is served with must-revalidate, so a browser has to
// ask on every visit, and any copy of it that got held anywhere - a proxy, a phone's
// offliner, an installed app's shell - can keep handing back the old bytes long after a
// new model shipped. With the hash in the name the URL changes whenever the bytes change,
// so the file can be cached as immutable and a new model can never be served under an old
// name. scripts/hash-stadium.mjs rewrites this file; do not hand-edit the strings.

export const STADIUM_ASSETS = {
  phone: "/stadium.5f3a1e59.glb",
  hd: "/stadium-hd.782072b4.glb",
  /* the Cairo stadium the manager sent: the one the Stadium Display, the match entrance and the
     round capture draw. Named by content hash by scripts/hash-stadium.mjs. */
  cairo: "/stadium-cairo.d34e74c9.glb",
} as const;
