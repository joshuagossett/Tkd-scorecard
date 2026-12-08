// Holds the page still while a pop-up is open. Pop-ups can stack (an "Are you sure?" box over a
// settings panel) and close in any order, so count them and let go only when the last one closes.
let open = 0;

export function lockScroll(page: { style: { overflow: string } } = document.body): () => void {
  if (open === 0) page.style.overflow = 'hidden';
  open += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    open -= 1;
    if (open === 0) page.style.overflow = '';
  };
}
