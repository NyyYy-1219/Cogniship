export interface CalendarExportDay {
  image: string | null;
  count: number;
  titles: string[];
}

export interface CalendarExportInput {
  year: number;
  /** 0-based month */
  month: number;
  days: ReadonlyMap<string, CalendarExportDay>;
  today: string;
  totalEntries: number;
  activeDays: number;
}

const W = 1600;
const PAD = 84;
const GAP = 16;
const GRID_TOP = 280;
const RADIUS = 18;
const INK = '#0a0a0a';
const MUTED = '#767676';
const MINT = '#7be3c4';
const BG = '#f7f7f4';
const FONT_SANS =
  '"Noto Sans SC", "Source Han Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif';
const FONT_MONO = '"JetBrains Mono", "Cascadia Mono", "Consolas", ui-monospace, monospace';
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

function sans(size: number, weight = 400): string {
  return `${weight} ${size}px ${FONT_SANS}`;
}

function mono(size: number, weight = 500): string {
  return `${weight} ${size}px ${FONT_MONO}`;
}

function isoOf(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let current = '';
  let overflow = false;

  for (const ch of chars) {
    if (current && ctx.measureText(current + ch).width > maxWidth) {
      lines.push(current);
      if (lines.length === maxLines) {
        overflow = true;
        current = '';
        break;
      }
      current = ch;
    } else {
      current += ch;
    }
  }
  if (!overflow && current) lines.push(current);
  if (overflow && lines.length) {
    lines[lines.length - 1] = ellipsize(ctx, `${lines[lines.length - 1]}…`, maxWidth);
  }
  return lines;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image load failed'));
    image.src = src;
  });
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const imageWidth = image.naturalWidth || image.width;
  const imageHeight = image.naturalHeight || image.height;
  if (!imageWidth || !imageHeight) return;
  const scale = Math.max(width / imageWidth, height / imageHeight);
  const drawWidth = imageWidth * scale;
  const drawHeight = imageHeight * scale;
  ctx.drawImage(
    image,
    x + (width - drawWidth) / 2,
    y + (height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );
}

export async function exportMonthCalendarImage(input: CalendarExportInput): Promise<void> {
  if (typeof document === 'undefined') throw new Error('当前环境不支持图片导出');
  const { year, month, days, today, totalEntries, activeDays } = input;

  // 等字体就绪再绘制，避免 Canvas 回退到默认字体
  if ('fonts' in document) await document.fonts.ready;

  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const rows = Math.ceil((offset + daysInMonth) / 7);
  const cells = Array.from({ length: rows * 7 }, (_, index) => {
    const date = new Date(year, month, 1 - offset + index);
    return {
      date,
      iso: isoOf(date),
      inMonth: date.getMonth() === month,
      day: date.getDate(),
    };
  });

  const imageUrls = new Set<string>();
  for (const cell of cells) {
    if (!cell.inMonth) continue;
    const info = days.get(cell.iso);
    if (info?.image) imageUrls.add(info.image);
  }
  const images = new Map<string, HTMLImageElement>();
  await Promise.all(
    [...imageUrls].map(async (src) => {
      try {
        images.set(src, await loadImage(src));
      } catch {
        // 单张图解码失败时退回纯文字卡片
      }
    }),
  );

  const cellW = (W - PAD * 2 - GAP * 6) / 7;
  const cellH = Math.round(cellW);
  const gridBottom = GRID_TOP + rows * cellH + (rows - 1) * GAP;
  const footerLineY = gridBottom + 32;
  const H = footerLineY + 74;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('当前浏览器不支持图片导出');

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  // ---------- 头部 ----------
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = MINT;
  ctx.beginPath();
  ctx.arc(PAD + 7, 75, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = sans(24, 700);
  ctx.fillText('识舟', PAD + 22, 83);
  const brandWidth = ctx.measureText('识舟').width;
  ctx.fillStyle = MUTED;
  ctx.font = mono(11, 500);
  ctx.fillText('COGNISHIP', PAD + 22 + brandWidth + 14, 81);

  ctx.textAlign = 'right';
  ctx.fillStyle = MUTED;
  ctx.font = mono(11, 500);
  ctx.fillText(
    `STUDY CALENDAR · ${year}.${String(month + 1).padStart(2, '0')}`,
    W - PAD,
    81,
  );
  ctx.textAlign = 'left';

  ctx.fillStyle = INK;
  ctx.font = sans(66, 700);
  ctx.fillText(`${year} 年 ${month + 1} 月`, PAD, 166);
  ctx.fillStyle = MUTED;
  ctx.font = sans(14, 500);
  ctx.fillText('作品日历  /  WORKS CALENDAR', PAD, 200);

  ctx.textAlign = 'right';
  ctx.fillStyle = INK;
  ctx.font = sans(31, 700);
  ctx.fillText(`${totalEntries} 条作品`, W - PAD, 163);
  ctx.fillStyle = MUTED;
  ctx.font = sans(13, 500);
  ctx.fillText(`${activeDays} 天有记录`, W - PAD, 196);
  ctx.textAlign = 'left';

  ctx.strokeStyle = 'rgba(10, 10, 10, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, 226);
  ctx.lineTo(W - PAD, 226);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = MUTED;
  ctx.font = sans(13, 500);
  WEEKDAYS.forEach((day, index) => {
    ctx.fillText(day, PAD + index * (cellW + GAP) + cellW / 2, 258);
  });
  ctx.textAlign = 'left';

  // ---------- 月历卡片 ----------
  cells.forEach((cell, index) => {
    const col = index % 7;
    const row = Math.floor(index / 7);
    const x = PAD + col * (cellW + GAP);
    const y = GRID_TOP + row * (cellH + GAP);
    const info = cell.inMonth ? days.get(cell.iso) : undefined;
    const hasInfo = !!info && info.count > 0;
    const image = info?.image ? images.get(info.image) : undefined;

    ctx.save();
    roundRectPath(ctx, x, y, cellW, cellH, RADIUS);
    ctx.clip();

    if (!cell.inMonth) {
      ctx.fillStyle = 'rgba(10, 10, 10, 0.028)';
      ctx.fillRect(x, y, cellW, cellH);
    } else if (image) {
      const imageHeight = cellH - 44;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y, cellW, cellH);
      drawCover(ctx, image, x, y, cellW, imageHeight);

      const topShade = ctx.createLinearGradient(x, y, x, y + 92);
      topShade.addColorStop(0, 'rgba(0, 0, 0, 0.36)');
      topShade.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = topShade;
      ctx.fillRect(x, y, cellW, 92);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y + imageHeight, cellW, cellH - imageHeight);
      ctx.strokeStyle = 'rgba(10, 10, 10, 0.06)';
      ctx.beginPath();
      ctx.moveTo(x + 1, y + imageHeight);
      ctx.lineTo(x + cellW - 1, y + imageHeight);
      ctx.stroke();
    } else if (hasInfo) {
      ctx.fillStyle = '#eefbf6';
      ctx.fillRect(x, y, cellW, cellH);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y, cellW, cellH);
    }
    ctx.restore();

    roundRectPath(ctx, x, y, cellW, cellH, RADIUS);
    ctx.strokeStyle = cell.inMonth
      ? hasInfo
        ? 'rgba(10, 10, 10, 0.10)'
        : 'rgba(10, 10, 10, 0.08)'
      : 'rgba(10, 10, 10, 0.035)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 邻月日期：只保留很淡的日期数字
    if (!cell.inMonth) {
      ctx.fillStyle = 'rgba(10, 10, 10, 0.20)';
      ctx.font = mono(12, 500);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(cell.day).padStart(2, '0'), x + 14, y + 24);
      return;
    }

    const isToday = cell.iso === today;

    // 日期角标
    const chipW = 40;
    const chipH = 26;
    const chipX = x + 12;
    const chipY = y + 12;
    roundRectPath(ctx, chipX, chipY, chipW, chipH, 8);
    ctx.fillStyle = isToday
      ? MINT
      : image
        ? 'rgba(255, 255, 255, 0.92)'
        : hasInfo
          ? '#ffffff'
          : 'rgba(10, 10, 10, 0.045)';
    ctx.fill();
    ctx.fillStyle = isToday ? INK : hasInfo ? INK : MUTED;
    ctx.font = mono(12, 600);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(cell.day).padStart(2, '0'), chipX + chipW / 2, chipY + chipH / 2 + 0.5);

    // 多条成果角标
    if (info && info.count > 1) {
      const badgeText = `${info.count} 件`;
      ctx.font = sans(11, 600);
      const badgeWidth = ctx.measureText(badgeText).width + 18;
      const badgeHeight = 24;
      const badgeX = x + cellW - 12 - badgeWidth;
      const badgeY = y + 12;
      roundRectPath(ctx, badgeX, badgeY, badgeWidth, badgeHeight, 12);
      ctx.fillStyle = image ? 'rgba(10, 10, 10, 0.82)' : INK;
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, badgeX + badgeWidth / 2, badgeY + badgeHeight / 2 + 0.5);
    }

    ctx.textAlign = 'left';
    if (image) {
      const title = info?.titles[0];
      if (title) {
        ctx.font = sans(14, 600);
        ctx.fillStyle = INK;
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(ellipsize(ctx, title, cellW - 28), x + 14, y + cellH - 16);
      }
    } else if (hasInfo) {
      const title = info?.titles[0] ?? '未命名作品';
      ctx.font = sans(14, 600);
      ctx.fillStyle = INK;
      ctx.textBaseline = 'alphabetic';
      const lines = wrapText(ctx, title, cellW - 32, 3);
      lines.forEach((line, lineIndex) => {
        ctx.fillText(line, x + 16, y + 62 + lineIndex * 21);
      });
    } else {
      // 空格子：呼应页面上的“＋”
      const centerX = x + cellW / 2;
      const centerY = y + cellH / 2 + 6;
      ctx.strokeStyle = 'rgba(10, 10, 10, 0.12)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(centerX - 7, centerY);
      ctx.lineTo(centerX + 7, centerY);
      ctx.moveTo(centerX, centerY - 7);
      ctx.lineTo(centerX, centerY + 7);
      ctx.stroke();
    }
  });

  // ---------- 底部 ----------
  ctx.strokeStyle = 'rgba(10, 10, 10, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, footerLineY);
  ctx.lineTo(W - PAD, footerLineY);
  ctx.stroke();

  ctx.fillStyle = MINT;
  ctx.beginPath();
  ctx.arc(PAD + 4, footerLineY + 39, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  ctx.font = sans(13, 600);
  ctx.fillText('识舟 · 学习日历', PAD + 16, footerLineY + 44);

  ctx.textAlign = 'right';
  ctx.fillStyle = MUTED;
  ctx.font = mono(11, 400);
  ctx.fillText(`EXPORTED ${today.replace(/-/g, '.')}`, W - PAD, footerLineY + 43);
  ctx.textAlign = 'left';

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png');
  });
  if (!blob) throw new Error('图片生成失败，请稍后重试');

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `识舟-学习日历-${year}-${String(month + 1).padStart(2, '0')}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
