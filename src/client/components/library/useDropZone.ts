import { useRef, useState, type DragEvent } from 'react';
import { hasDragItem, hasFiles, readDragItem, type LibraryItem } from '../../lib/library';

interface DropZoneOptions {
  /** Panelden bir öğe bırakıldığında */
  onItem?: (item: LibraryItem, e: DragEvent) => void;
  /** Masaüstünden dosya bırakıldığında */
  onFiles?: (files: FileList, e: DragEvent) => void;
  disabled?: boolean;
}

/**
 * Hem panel öğelerini hem de işletim sisteminden sürüklenen dosyaları kabul eden drop alanı.
 * İç içe elemanlarda dragenter/dragleave titremesini derinlik sayacıyla önler.
 */
export function useDropZone({ onItem, onFiles, disabled = false }: DropZoneOptions) {
  const [isOver, setIsOver] = useState(false);
  const depth = useRef(0);

  const accepts = (e: DragEvent) => !disabled && ((onItem && hasDragItem(e)) || (onFiles && hasFiles(e)));

  const handlers = {
    onDragEnter: (e: DragEvent) => {
      if (!accepts(e)) return;
      depth.current += 1;
      setIsOver(true);
    },
    onDragOver: (e: DragEvent) => {
      if (!accepts(e)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy';
    },
    onDragLeave: (e: DragEvent) => {
      if (!accepts(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setIsOver(false);
    },
    onDrop: (e: DragEvent) => {
      if (!accepts(e)) return;
      e.preventDefault();
      e.stopPropagation();
      depth.current = 0;
      setIsOver(false);
      const item = readDragItem(e);
      if (item) onItem?.(item, e);
      else if (e.dataTransfer.files.length) onFiles?.(e.dataTransfer.files, e);
    },
  };

  return { isOver, handlers };
}
