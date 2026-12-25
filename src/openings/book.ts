/** The opening book (public/openings/book.json): named positions by SAN path, loaded once. */
import { bookName, type Book } from './tree';

let cache: Book | null = null;

export async function loadBook(): Promise<Book> {
  if (cache) return cache;
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}openings/book.json`);
    cache = res.ok ? await res.json() : {};
  } catch (e) {
    console.warn('Opening book failed to load', e);
    cache = {};
  }
  return cache as Book;
}

/** How many of a game's first moves are book: up to its deepest named position. */
export function bookDepth(book: Book, sans: readonly string[]): number {
  return bookName(book, sans.slice(0, 40).join(' '))?.bookPly ?? 0;
}
