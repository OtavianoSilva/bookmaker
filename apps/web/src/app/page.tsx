import { BookLibrary } from "./BookLibrary";

export default function Home() {
  return <main className="app-shell">
    <header className="topbar"><a href="/" className="brand"><span className="brand-mark">b.</span><span>bookmaker<small>ESCRITA & PUBLICAÇÃO</small></span></a><span className="local-badge"><i /> ambiente local</span></header>
    <BookLibrary />
    <footer className="site-footer"><span>Bookmaker</span><span>Seu espaço para escrever com intenção.</span></footer>
  </main>;
}
