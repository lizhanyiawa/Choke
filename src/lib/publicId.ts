/** 玩家公开编号的统一写法：至少四位，前面补零（1 → 0001）。只是显示格式，库里的数值不变；调用处自己加 `#` */
export function formatPublicId(publicId: number): string {
  return String(publicId).padStart(4, "0")
}
