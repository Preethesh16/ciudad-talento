import {drawDetail} from './pixel-detail.bundle.js';

const active = new Map();
self.onmessage = async ({data}) => {
  const {id, x, y, z, size} = data;
  if (data.cancel) {
    active.delete(id);
    return;
  }
  active.set(id, true);
  try {
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d', {willReadFrequently:true});
    ctx.scale(size / 256, size / 256);
    const overviewFallback=await drawDetail(ctx, {x, y, z}, () => !active.has(id));
    if (!active.has(id)) return;
    const bitmap = canvas.transferToImageBitmap();
    self.postMessage({id, bitmap, overviewFallback}, [bitmap]);
  } catch {
    if (active.has(id)) self.postMessage({id, error:true});
  } finally {
    active.delete(id);
  }
};
