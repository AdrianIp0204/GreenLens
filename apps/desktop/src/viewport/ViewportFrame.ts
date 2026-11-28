/** All visible panes compose one WebGL canvas. Draw that canvas once per change batch. */
export class ViewportFrame {
  private pending: number | null = null;
  private disposed = false;

  constructor(private draw: () => void) {}

  request = () => {
    if (this.disposed || this.pending !== null) return;
    this.pending = window.requestAnimationFrame(() => {
      this.pending = null;
      if (!this.disposed) this.draw();
    });
  };

  dispose() {
    this.disposed = true;
    if (this.pending !== null) window.cancelAnimationFrame(this.pending);
    this.pending = null;
  }
}
