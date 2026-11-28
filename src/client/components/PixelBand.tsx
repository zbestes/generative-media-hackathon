const COLUMNS = 48;

interface PixelBandProps {
  /** Dolu piksellerin rengi (bir sonraki bölümün zemin rengi) */
  color: string;
  /** Boş piksellerin arasına serpiştirilen vurgu renkleri */
  accents?: string[];
  rows?: number;
  className?: string;
}

/**
 * Bölümler arasındaki piksel geçiş şeridi: aşağı doğru yoğunlaşan, her çizimde aynı çıkan desen.
 * Tamamen dekoratiftir.
 */
export function PixelBand({ color, accents = [], rows = 3, className }: PixelBandProps) {
  const cells: string[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < COLUMNS; col += 1) {
      const filled = (col * 37 + row * 91 + col * col * 3) % 11 < (row + 1) * (10 / rows);
      const accent = accents.length > 0 && (col * 13 + row * 7) % 29 === 0 ? accents[(col + row) % accents.length] : 'transparent';
      cells.push(filled ? color : accent);
    }
  }
  return (
    <div aria-hidden className={className} style={{ display: 'grid', gridTemplateColumns: `repeat(${COLUMNS}, minmax(0, 1fr))` }}>
      {cells.map((background, index) => (
        <span key={index} style={{ aspectRatio: '1 / 1', background }} />
      ))}
    </div>
  );
}
