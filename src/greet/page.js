// スクロールするのは、この枠の中だけ。海は枠の外に置くので、スクロールしても動かない
export const page = { el: null, get y() { return this.el.scrollTop; }, set y(v) { this.el.scrollTop = v; }, get max() { return this.el.scrollHeight - this.el.clientHeight; } };
