import { useState } from "react";
import Star3D from "./Star3D.js";
import SpaceBg from "./SpaceBg.js";
import "./style.css";

export default function RegisterPage({ onAuth }) {
  const [login, setLogin] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState("idle");

  const strength = [
    password.length >= 8,
    /[a-zа-яё]/.test(password) && /[A-ZА-ЯЁ]/.test(password),
    /\d/.test(password),
    /[^A-Za-zА-Яа-яЁё0-9]/.test(password),
  ].filter(Boolean).length;

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!/^\S+@\S+\.\S+$/.test(email)) next.email = "Введите почту в формате name@example.com";
    if (password.length < 8) next.password = "Пароль должен быть не короче 8 символов";
    setErrors(next);
    if (Object.keys(next).length) return;

    setStatus("loading");
    try {
      await onAuth(login ? "login" : "register", { email, password });
    } catch (err) {
      setStatus("idle");
      setErrors({ form: err.message });
    }
  };

  return (
    <main className="reg">
      <section className="reg-left">
        <SpaceBg />
        <div className="reg-card">
            <form onSubmit={submit} noValidate>
              <h1>{login ? "Вход" : "Создайте аккаунт"}</h1>
              <p className="reg-sub">Нужны только почта и пароль.</p>

              <div className="reg-field">
                <label htmlFor="email">Почта</label>
                <input id="email" type="email" autoComplete="email" placeholder="name@example.com"
                  value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} />
                {errors.email && <p className="reg-error" role="alert">{errors.email}</p>}
              </div>

              <div className="reg-field">
                <label htmlFor="password">Пароль</label>
                <input id="password" type={show ? "text" : "password"} autoComplete={login ? "current-password" : "new-password"}
                  style={{ paddingRight: 90 }} value={password}
                  onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password} />
                <button type="button" className="reg-toggle" onClick={() => setShow(!show)}>
                  {show ? "Скрыть" : "Показать"}
                </button>
                <div className="reg-meter" aria-hidden="true">
                  {[0, 1, 2, 3].map((i) => <i key={i} className={i < strength ? "on" : ""} />)}
                </div>
                {errors.password
                  ? <p className="reg-error" role="alert">{errors.password}</p>
                  : <p className="reg-hint">От 8 символов. Надёжнее с буквами разного регистра, цифрами и знаками.</p>}
              </div>

              {errors.form && <p className="reg-error" role="alert">{errors.form}</p>}
              <button className="reg-submit" disabled={status === "loading"}>
                {status === "loading" ? "Подождите…" : login ? "Войти" : "Создать аккаунт"}
              </button>
              <p className="reg-login"><button type="button" className="reg-switch" onClick={() => { setLogin(!login); setErrors({}); }}>{login ? "Нет аккаунта? Создать" : "Уже есть аккаунт? Войти"}</button></p>
            </form>
        </div>
      </section>
      <section className="reg-right">
        <Star3D strength={strength} />
      </section>
    </main>
  );
}