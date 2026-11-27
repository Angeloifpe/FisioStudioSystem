import { useState } from "react";
import { Icon } from "./Icon";
import { Avatar } from "./basicos";
import { useApp } from "./contexto";

export function AppBar({ nome, tabs, ativa, chip }) {
  const { sair, me } = useApp();
  const [menu, setMenu] = useState(false);
  return (
    <div className="appbar">
      <div className="container">
        <div className="appbar-inner">
          <a href="#/" className="logo-mark" style={{ marginRight: 8 }}><Icon.Logo size={130} color="#fff" /></a>
          {tabs && (
            <nav className="appbar-tabs">
              {tabs.map((t) => <a key={t.key} href={t.href} className={ativa === t.key ? "active" : ""}>{t.label}</a>)}
            </nav>
          )}
          <div className="appbar-user">
            {chip}
            <span className="user-name">{nome}</span>
            <a href="#/conta" title="Minha conta"><Avatar name={nome} foto={me?.foto_perfil} /></a>
            {tabs && <button className="hamburger" onClick={() => setMenu((v) => !v)} aria-label="Menu"><Icon.Menu /></button>}
            <button className="btn-icone-claro" onClick={sair} title="Sair" aria-label="Sair"><Icon.Logout /></button>
          </div>
        </div>
      </div>
      {tabs && menu && (
        <div className="menu-mobile">
          {tabs.map((t) => <a key={t.key} href={t.href} onClick={() => setMenu(false)}>{t.label}</a>)}
          <a href="#/conta" onClick={() => setMenu(false)}>Minha conta</a>
        </div>
      )}
    </div>
  );
}

export function NavInferior({ itens, ativa }) {
  return (
    <div className="mobile-admin-nav">
      {itens.map((it) => <a key={it.key} href={it.href} className={ativa === it.key ? "active" : ""}>{it.icon}<span>{it.curto || it.label}</span></a>)}
    </div>
  );
}
