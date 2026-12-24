/**
 * Putting the head on the body, on the server, with sharp.
 *
 * Everything here is deterministic: the same head and the same club always produce the same
 * avatar, which is what makes it safe to cache by path and what lets a manager regenerate without
 * the picture drifting. No model is called from this file.
 */

import { bodySvg, CANVAS, HEAD_WIDTH, NECK_X, NECK_Y } from "./body";

export type Composed = { avatar: Buffer; thumb: Buffer };

const AVATAR_SIZE = 512;
const THUMB_SIZE = 128;

export async function composeAvatar(head: Buffer, colors: { primary: string; secondary: string; neck: string }): Promise<Composed> {
  const sharp = (await import("sharp")).default;

  const headMeta = await sharp(head).metadata();
  if (!headMeta.width || !headMeta.height) throw new Error("the head has no size");
  const scale = HEAD_WIDTH / headMeta.width;
  const headHeight = Math.round(headMeta.height * scale);

  const resized = await sharp(head)
    .resize({ width: HEAD_WIDTH, height: headHeight, fit: "fill" })
    .png()
    .toBuffer();

  const body = await sharp(Buffer.from(bodySvg(colors.primary, colors.secondary, colors.neck)))
    .png()
    .toBuffer();

  const left = Math.round(NECK_X - HEAD_WIDTH / 2);
  const top = Math.round(NECK_Y - headHeight);

  const full = await sharp(body)
    .composite([{ input: resized, left: Math.max(0, left), top: Math.max(0, top) }])
    .png()
    .toBuffer();

  const avatar = await sharp(full).resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover" }).png({ compressionLevel: 9 }).toBuffer();
  const thumb = await sharp(full).resize(THUMB_SIZE, THUMB_SIZE, { fit: "cover" }).png({ compressionLevel: 9 }).toBuffer();

  return { avatar, thumb };
}

export const AVATAR_CANVAS = CANVAS;
