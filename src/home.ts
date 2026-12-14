import "../shared/base.css";
import { initApp } from "../shared/telegram";

initApp();

const list = document.querySelector<HTMLUListElement>("#pages")!;
for (const page of __PAGES__) {
  const li = document.createElement("li");
  const a = document.createElement("a");
  a.href = `./${page}/`;
  a.textContent = page;
  li.appendChild(a);
  list.appendChild(li);
}
