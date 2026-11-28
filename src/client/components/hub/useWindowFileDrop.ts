import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files'));

/**
 * Masaüstünden sürüklenen dosyaları sayfanın her yerinde kabul eder.
 * Kendi drop alanı olan bileşenler (ürün kaynağı, editör tepsisi, içerik paneli) önceliklidir:
 * onlar bırakmayı `preventDefault` / `stopPropagation` ile sahiplenir, burada atlanır.
 *
 * @returns sayfa üzerinde dosya sürükleniyor mu (genel bırakma katmanını göstermek için)
 */
export function useWindowFileDrop(onFiles: (files: FileList) => void, enabled = true): boolean {
  const [active, setActive] = useState(false);
  const onFilesRef = useRef(onFiles);

  useLayoutEffect(() => {
    onFilesRef.current = onFiles;
  });

  useEffect(() => {
    if (!enabled) return;
    // dragenter/dragleave her alt eleman için tetiklenir; titremeyi derinlik sayacı önler.
    let depth = 0;
    const reset = () => {
      depth = 0;
      setActive(false);
    };
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth += 1;
      setActive(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setActive(false);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      // Varsayılan davranış dosyayı tarayıcıda açmaktır; bırakmaya izin ver.
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e) || e.defaultPrevented) return;
      e.preventDefault();
      if (e.dataTransfer?.files.length) onFilesRef.current(e.dataTransfer.files);
    };

    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('dragover', onOver);
    // Yakalama aşamasında: yerel bir alan yayılımı durdursa da katman kapanır.
    window.addEventListener('drop', reset, true);
    window.addEventListener('drop', onDrop);
    window.addEventListener('dragend', reset);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', reset, true);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('dragend', reset);
    };
  }, [enabled]);

  return enabled && active;
}
