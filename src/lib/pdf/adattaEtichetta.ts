import type { Page } from "puppeteer";

// Le etichette Zebra usano caratteri grandi, con font-size:calc(Npx * var(--s,1)): se con dati lunghi
// il testo esce dall'etichetta, riduce la scala a piccoli passi (minimo 70%) finché ci sta.
export async function adattaEtichetta(page: Page) {
  await page.evaluate(() => {
    const label = document.querySelector<HTMLElement>(".label");
    if (!label) return;
    const margine = 3; // px, circa 0,8mm dal bordo
    for (let s = 1; s >= 0.7; s -= 0.05) {
      label.style.setProperty("--s", s.toFixed(2));
      const l = label.getBoundingClientRect();
      const fuori = Array.from(label.querySelectorAll("div")).some((el) => {
        const r = el.getBoundingClientRect();
        return r.top < l.top + margine || r.bottom > l.bottom - margine;
      });
      if (!fuori) break;
    }
  });
}
