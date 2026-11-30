import { useEffect, useState } from "react";
import CharacterGraph from "./CharacterGraph";

type Character = {
  id: string;
  name: string;
  role: string;
  personality: string;
  appearance: string;
  memo: string;
  relations: string;
  layoutX?: number | null;
  layoutY?: number | null;
  avatar?: string;
};

type Relation = { targetId: string; label: string };

const parseRel = (raw: string): Relation[] => {
  try {
    const a = JSON.parse(raw);
    return Array.isArray(a)
      ? a.map((r: { targetId?: unknown; label?: unknown }) => ({
          targetId: String(r?.targetId ?? ""),
          label: String(r?.label ?? ""),
        }))
      : [];
  } catch {
    return [];
  }
};

type Form = Omit<Character, "id"> & { id: string };

const ROLES = ["主人公", "ヒロイン", "ライバル", "敵役", "仲間", "脇役", "その他"];

const emptyForm: Form = {
  id: "",
  name: "",
  role: "",
  personality: "",
  appearance: "",
  memo: "",
  relations: "[]",
  avatar: "",
};

export const roleStyle: Record<string, string> = {
  主人公: "bg-indigo-100 text-indigo-800",
  ヒロイン: "bg-pink-100 text-pink-800",
  ライバル: "bg-orange-100 text-orange-800",
  敵役: "bg-red-100 text-red-800",
  仲間: "bg-green-100 text-green-800",
};

export type Appearance = {
  episodeId: string;
  episodeTitle: string;
  no: number;
  title: string;
};

export default function CharacterPanel({
  onChange,
  appearances,
  onOpenEpisode,
  episodeTitle,
  episodeCharacterIds,
  focus,
}: {
  onChange?: (list: { id: string; name: string; role: string; avatar?: string }[]) => void;
  appearances?: Record<string, Appearance[]>;
  onOpenEpisode?: (episodeId: string) => void;
  episodeTitle?: string;
  episodeCharacterIds?: string[];
  focus?: { id: string; n: number };
}) {
  const [open, setOpen] = useState(false);
  const [charQuery, setCharQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [characters, setCharacters] = useState<Character[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [expandedId, setExpandedId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [graphOpen, setGraphOpen] = useState(false);
  const [graphScope, setGraphScope] = useState<"all" | "episode">("all");
  const [linkMode, setLinkMode] = useState(false);
  const [linkFrom, setLinkFrom] = useState("");
  const [linkTo, setLinkTo] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [moveMode, setMoveMode] = useState(false);
  const [notice, setNotice] = useState("");
  const [importing, setImporting] = useState(false);
  const [editEdge, setEditEdge] = useState<{ from: string; idx: number } | null>(null);
  const [editLabel, setEditLabel] = useState("");

  const load = async () => {
    try {
      const res = await fetch("/api/characters");
      if (!res.ok) throw new Error();
      const list: Character[] = await res.json();
      setCharacters(list);
      onChange?.(list.map((c) => ({ id: c.id, name: c.name, role: c.role, avatar: c.avatar })));
      setError("");
    } catch {
      setError("キャラクターを読み込めませんでした");
    } finally {
      setLoaded(true);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const send = async (method: string, body: unknown) => {
    const res = await fetch("/api/characters", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error();
    return res.json();
  };

  const save = async () => {
    if (!form || !form.name.trim() || saving) return;
    setSaving(true);
    try {
      if (form.id) {
        await send("PATCH", form);
      } else {
        await send("POST", form);
      }
      setForm(null);
      await load();
    } catch {
      setError("キャラクターを保存できませんでした");
    } finally {
      setSaving(false);
    }
  };

  const selectEdge = (from: string, idx: number) => {
    const c = characters.find((x) => x.id === from);
    const rel = c ? parseRel(c.relations ?? "[]")[idx] : undefined;
    if (!rel) return;
    setEditEdge({ from, idx });
    setEditLabel(rel.label);
  };

  const saveEdge = async (remove: boolean) => {
    if (!editEdge || saving) return;
    const from = characters.find((c) => c.id === editEdge.from);
    if (!from) return;
    if (remove && !window.confirm("この関係を削除します。よろしいですか？")) return;
    setSaving(true);
    try {
      const rels = parseRel(from.relations ?? "[]");
      const next = remove
        ? rels.filter((_, i) => i !== editEdge.idx)
        : rels.map((r, i) => (i === editEdge.idx ? { ...r, label: editLabel.trim() } : r));
      await send("PATCH", { ...from, relations: JSON.stringify(next) });
      setEditEdge(null);
      await load();
    } catch {
      setError("関係を保存できませんでした");
    } finally {
      setSaving(false);
    }
  };

  const onNodeMove = async (id: string, x: number, y: number) => {
    setCharacters((prev) => prev.map((c) => (c.id === id ? { ...c, layoutX: x, layoutY: y } : c)));
    try {
      await send("PATCH", { layout: [{ id, x, y }] });
    } catch {
      setError("配置を保存できませんでした");
      await load();
    }
  };

  const resetLayout = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await send("PATCH", { layout: characters.map((c) => ({ id: c.id, x: null, y: null })) });
      await load();
    } catch {
      setError("配置をリセットできませんでした");
    } finally {
      setSaving(false);
    }
  };

  const pickAvatar = async (file: File | undefined) => {
    if (!file || !form) return;
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error());
        img.src = url;
      });
      const size = 128;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const side = Math.min(img.width, img.height);
      canvas
        .getContext("2d")
        ?.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      const data = canvas.toDataURL("image/jpeg", 0.8);
      setForm((f) => (f ? { ...f, avatar: data } : f));
    } catch {
      setError("画像を読み込めませんでした");
    }
  };

  useEffect(() => {
    if (!focus) return;
    setOpen(true);
    setCharQuery("");
    setRoleFilter("");
    setExpandedId(focus.id);
    const t = setTimeout(() => {
      document
        .getElementById(`char-${focus.id}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n]);

  const kw = charQuery.trim().toLowerCase();
  const filtering = kw !== "" || roleFilter !== "";
  const shown = characters.filter(
    (c) =>
      (roleFilter === "" || c.role === roleFilter) &&
      (kw === "" ||
        [c.name, c.role, c.personality, c.appearance, c.memo].some((t) =>
          (t ?? "").toLowerCase().includes(kw)
        ))
  );
  const usedRoles = ROLES.filter((r) => characters.some((c) => c.role === r));

  const resetLink = () => {
    setLinkFrom("");
    setLinkTo("");
    setLinkLabel("");
  };

  const onGraphSelect = (id: string) => {
    if (!linkMode) {
      openCharacter(id);
      return;
    }
    if (!linkFrom) setLinkFrom(id);
    else if (id === linkFrom) resetLink();
    else setLinkTo(id);
  };

  const addRelation = async () => {
    const from = characters.find((c) => c.id === linkFrom);
    if (!from || !linkTo || saving) return;
    setSaving(true);
    try {
      const next = [...parseRel(from.relations ?? "[]"), { targetId: linkTo, label: linkLabel.trim() }];
      await send("PATCH", { ...from, relations: JSON.stringify(next) });
      resetLink();
      await load();
    } catch {
      setError("関係を保存できませんでした");
    } finally {
      setSaving(false);
    }
  };

  const exportJson = () => {
    const data = {
      app: "mangasync-characters",
      version: 1,
      exportedAt: new Date().toISOString(),
      characters: characters.map((c) => ({
        id: c.id,
        name: c.name,
        role: c.role,
        personality: c.personality,
        appearance: c.appearance,
        memo: c.memo,
        relations: parseRel(c.relations ?? "[]"),
        layoutX: c.layoutX ?? null,
        layoutY: c.layoutY ?? null,
        avatar: c.avatar ?? "",
      })),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `characters-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice(`${characters.length}人分を書き出しました`);
  };

  const importJson = async (file: File) => {
    if (importing) return;
    setImporting(true);
    setNotice("");
    setError("");
    try {
      const data = JSON.parse(await file.text());
      if (data?.app !== "mangasync-characters" || !Array.isArray(data.characters)) {
        setError("このファイルは読み込めません（MangaSyncのキャラクター書き出しではありません）");
        return;
      }
      const room = Math.max(0, 200 - characters.length);
      const items = data.characters.slice(0, room);
      const idMap = new Map<string, string>();
      const created: Character[] = [];
      for (const it of items) {
        if (!it?.name) continue;
        const c: Character = await send("POST", {
          name: it.name,
          role: it.role,
          personality: it.personality,
          appearance: it.appearance,
          memo: it.memo,
          relations: "[]",
          avatar: it.avatar,
        });
        idMap.set(String(it.id), c.id);
        created.push(c);
      }
      for (const it of items) {
        const newId = idMap.get(String(it?.id));
        const c = created.find((x) => x.id === newId);
        if (!c || !Array.isArray(it.relations)) continue;
        const rels = it.relations
          .map((r: { targetId?: unknown; label?: unknown }) => ({
            targetId: idMap.get(String(r?.targetId)) ?? "",
            label: String(r?.label ?? ""),
          }))
          .filter((r: Relation) => r.targetId);
        if (rels.length) await send("PATCH", { ...c, relations: JSON.stringify(rels) });
      }
      const layout = items
        .map((it: { id?: unknown; layoutX?: unknown; layoutY?: unknown }) => ({
          id: idMap.get(String(it?.id)) ?? "",
          x: typeof it?.layoutX === "number" ? it.layoutX : null,
          y: typeof it?.layoutY === "number" ? it.layoutY : null,
        }))
        .filter((l: { id: string; x: number | null }) => l.id && l.x !== null);
      if (layout.length) await send("PATCH", { layout });
      await load();
      setNotice(
        `${created.length}人を追加しました` +
          (data.characters.length > items.length ? "（200人の上限のため一部は読み込めませんでした）" : "")
      );
    } catch {
      setError("読み込み中に失敗しました。一部だけ追加されている場合があります");
      await load();
    } finally {
      setImporting(false);
    }
  };

  const saveImage = async () => {
    try {
      const svg = document.querySelector("#rel-graph svg");
      if (!svg) return;
      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", "800");
      clone.setAttribute("height", "780");
      clone.setAttribute("font-family", "sans-serif");
      const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      bg.setAttribute("width", "400");
      bg.setAttribute("height", "390");
      bg.setAttribute("fill", "#ffffff");
      clone.insertBefore(bg, clone.firstChild);
      const xml = new XMLSerializer().serializeToString(clone);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error());
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
      });
      const canvas = document.createElement("canvas");
      canvas.width = 800;
      canvas.height = 780;
      canvas.getContext("2d")?.drawImage(img, 0, 0, 800, 780);
      const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, "image/png"));
      if (!blob) throw new Error();
      const file = new File([blob], "relations.png", { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
        } catch {
          /* 共有をキャンセルした場合 */
        }
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "relations.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      setError("画像を作成できませんでした");
    }
  };

  const openCharacter = (id: string) => {
    setExpandedId(id);
    setTimeout(() => {
      document.getElementById(`char-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 50);
  };

  const moveChar = async (id: string, dir: -1 | 1) => {
    if (saving) return;
    const i = characters.findIndex((c) => c.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= characters.length) return;
    const next = [...characters];
    [next[i], next[j]] = [next[j], next[i]];
    setCharacters(next);
    onChange?.(next.map((c) => ({ id: c.id, name: c.name, role: c.role, avatar: c.avatar })));
    try {
      await send("PATCH", { order: next.map((c) => c.id) });
    } catch {
      setError("並べ替えを保存できませんでした");
      await load();
    }
  };

  const remove = async (c: Character) => {
    if (saving) return;
    if (!window.confirm(`「${c.name}」を削除します。元に戻せません。よろしいですか？`)) return;
    setSaving(true);
    try {
      await send("DELETE", { id: c.id });
      if (form?.id === c.id) setForm(null);
      await load();
    } catch {
      setError("キャラクターを削除できませんでした");
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof Form, label: string, rows: number, placeholder: string) => (
    <label className="block">
      <span className="text-xs font-bold text-gray-500">{label}</span>
      <textarea
        value={form ? form[key] : ""}
        onChange={(e) => form && setForm({ ...form, [key]: e.target.value })}
        rows={rows}
        placeholder={placeholder}
        className="mt-1 w-full rounded-lg border border-gray-300 p-2 text-sm"
      />
    </label>
  );

  return (
    <section className="bg-white rounded-xl border border-gray-200">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between p-3 text-left"
      >
        <span className="font-bold text-sm">
          👥 キャラクター設定
          {loaded && (
            <span className="ml-2 text-[11px] font-normal text-gray-400">
              {characters.length}人
            </span>
          )}
        </span>
        <span className="text-gray-400 text-sm">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-3 border-t border-gray-100 pt-3">
          {error && (
            <p className="rounded-lg bg-red-50 text-red-700 text-xs p-2">
              ⚠️ {error}
            </p>
          )}

          {!loaded && <p className="text-sm text-gray-500">⏳ 読み込み中...</p>}

          {loaded && characters.length === 0 && !form && (
            <p className="text-sm text-gray-500">
              🌱 まだキャラクターがいません。下から追加してください
            </p>
          )}

          {characters.length >= 2 && (
            <div className="space-y-1">
              <div className="relative">
                <input
                  value={charQuery}
                  onChange={(e) => setCharQuery(e.target.value)}
                  placeholder="🔎 名前・性格・メモから検索"
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 pr-9 text-sm"
                />
                {charQuery && (
                  <button
                    onClick={() => setCharQuery("")}
                    aria-label="検索をクリア"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 px-1"
                  >
                    ✕
                  </button>
                )}
              </div>
              {usedRoles.length > 1 && (
                <div className="flex flex-wrap gap-1">
                  {["", ...usedRoles].map((r) => (
                    <button
                      key={r || "all"}
                      onClick={() => setRoleFilter(r)}
                      className={`text-[11px] rounded-full border px-2 py-0.5 ${
                        roleFilter === r
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-white text-gray-600 border-gray-300"
                      }`}
                    >
                      {r || "すべて"}
                    </button>
                  ))}
                </div>
              )}
              {filtering && shown.length === 0 && (
                <p className="text-xs text-gray-500">該当するキャラクターはいません</p>
              )}
            </div>
          )}

          <div className="space-y-2">
            {shown.map((c) => {
              const expanded = expandedId === c.id;
              return (
                <div key={c.id} id={`char-${c.id}`} className="rounded-lg border border-gray-200">
                  <div className="flex items-stretch">
                  <button
                    onClick={() => setExpandedId(expanded ? "" : c.id)}
                    className="flex-1 min-w-0 flex items-center justify-between gap-2 p-2 text-left"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {c.avatar && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.avatar} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
                      )}
                      <span className="font-medium text-sm truncate">{c.name}</span>
                    </span>
                    {c.role && (
                      <span
                        className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full ${
                          roleStyle[c.role] ?? "bg-gray-100 text-gray-700"
                        }`}
                      >
                        {c.role}
                      </span>
                    )}
                  </button>
                  {characters.length > 1 && !filtering && (
                    <div className="flex flex-col border-l border-gray-100">
                      <button
                        onClick={() => moveChar(c.id, -1)}
                        disabled={characters[0].id === c.id || saving}
                        aria-label="上へ"
                        className="flex-1 px-3 text-gray-500 disabled:opacity-20"
                      >
                        ▲
                      </button>
                      <button
                        onClick={() => moveChar(c.id, 1)}
                        disabled={characters[characters.length - 1].id === c.id || saving}
                        aria-label="下へ"
                        className="flex-1 px-3 text-gray-500 border-t border-gray-100 disabled:opacity-20"
                      >
                        ▼
                      </button>
                    </div>
                  )}
                  </div>
                  {expanded && (
                    <div className="px-2 pb-2 space-y-2 text-sm">
                      {c.avatar && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.avatar} alt={c.name} className="h-24 w-24 rounded-xl object-cover border border-gray-200" />
                      )}
                      {c.personality && (
                        <p className="whitespace-pre-wrap">
                          <span className="text-xs font-bold text-gray-500">性格・口調　</span>
                          {c.personality}
                        </p>
                      )}
                      {c.appearance && (
                        <p className="whitespace-pre-wrap">
                          <span className="text-xs font-bold text-gray-500">外見　</span>
                          {c.appearance}
                        </p>
                      )}
                      {c.memo && (
                        <p className="whitespace-pre-wrap">
                          <span className="text-xs font-bold text-gray-500">メモ　</span>
                          {c.memo}
                        </p>
                      )}
                      {(() => {
                        const out = parseRel(c.relations ?? "[]").filter((r) =>
                          characters.some((o) => o.id === r.targetId)
                        );
                        const inc = characters.flatMap((o) =>
                          parseRel(o.relations ?? "[]")
                            .filter((r) => r.targetId === c.id)
                            .map((r) => ({ from: o.name, label: r.label }))
                        );
                        if (out.length === 0 && inc.length === 0) return null;
                        return (
                          <div>
                            <p className="text-xs font-bold text-gray-500">🔗 関係性</p>
                            <ul className="mt-1 space-y-0.5 text-xs">
                              {out.map((r, k) => (
                                <li key={"o" + k}>
                                  → {characters.find((o) => o.id === r.targetId)?.name}
                                  {r.label && <span className="text-gray-500">：{r.label}</span>}
                                </li>
                              ))}
                              {inc.map((r, k) => (
                                <li key={"i" + k} className="text-gray-600">
                                  ← {r.from}から
                                  {r.label && <span className="text-gray-500">：{r.label}</span>}
                                </li>
                              ))}
                            </ul>
                          </div>
                        );
                      })()}
                      {!c.personality && !c.appearance && !c.memo && (
                        <p className="text-xs text-gray-400">（詳細はまだありません）</p>
                      )}
                      <div>
                        <p className="text-xs font-bold text-gray-500">🎬 登場シーン</p>
                        {(appearances?.[c.id] ?? []).length === 0 ? (
                          <p className="text-xs text-gray-400 mt-1">
                            まだ登場するシーンがありません（📐 構成のシーンで「登場」を選び、保存すると表示されます）
                          </p>
                        ) : (
                          <ul className="mt-1 space-y-1">
                            {(appearances?.[c.id] ?? []).map((a, k) => (
                              <li key={k}>
                                <button
                                  onClick={() => onOpenEpisode?.(a.episodeId)}
                                  className="w-full text-left text-xs rounded-lg border border-gray-200 px-2 py-1.5"
                                >
                                  <span className="font-medium">{a.episodeTitle}</span>
                                  <span className="text-gray-500">
                                    {" "}
                                    ・シーン{a.no}
                                    {a.title ? `：${a.title}` : ""}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setForm({ ...c })}
                          className="text-xs border border-indigo-200 text-indigo-700 rounded-lg px-3 py-1.5"
                        >
                          ✏️ 編集
                        </button>
                        <button
                          onClick={() => remove(c)}
                          disabled={saving}
                          className="text-xs border border-red-200 text-red-600 rounded-lg px-3 py-1.5 disabled:opacity-40"
                        >
                          🗑️ 削除
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {characters.length > 1 && (
            <div>
              <button
                onClick={() => setGraphOpen(!graphOpen)}
                className="text-xs font-bold text-gray-500"
              >
                🕸️ 人物相関図 {graphOpen ? "▲" : "▼"}
              </button>
              {graphOpen && (
                <div id="rel-graph" className="mt-2 rounded-lg border border-gray-200 p-2">
                  {episodeTitle !== undefined && (
                    <div className="flex gap-1 mb-2 text-xs">
                      {(["all", "episode"] as const).map((k) => (
                        <button
                          key={k}
                          onClick={() => setGraphScope(k)}
                          className={`rounded-full border px-3 py-1 ${
                            graphScope === k
                              ? "bg-indigo-600 text-white border-indigo-600"
                              : "bg-white text-gray-600 border-gray-300"
                          }`}
                        >
                          {k === "all" ? "全体" : "このエピソード"}
                        </button>
                      ))}
                    </div>
                  )}
                  {graphScope === "episode" && episodeTitle !== undefined ? (
                    (episodeCharacterIds ?? []).length === 0 ? (
                      <p className="text-xs text-gray-400">
                        「{episodeTitle}」のシーンに登場キャラがまだ設定されていません（📐 構成で「登場」を選び、保存してください）
                      </p>
                    ) : (
                      <>
                        <p className="text-[11px] text-gray-400 mb-1">
                          「{episodeTitle}」の登場キャラ同士の関係
                        </p>
                        <CharacterGraph
                          characters={characters.filter((c) =>
                            (episodeCharacterIds ?? []).includes(c.id)
                          )}
                          onSelect={onGraphSelect}
                          showAll={linkMode || moveMode}
                          selectedId={linkFrom}
                          secondId={linkTo}
                      draggable={moveMode}
                      onMove={onNodeMove}
                      selectedEdge={editEdge}
                      onEdgeSelect={linkMode || moveMode ? undefined : selectEdge}
                        />
                      </>
                    )
                  ) : (
                    <CharacterGraph
                      characters={characters}
                      onSelect={onGraphSelect}
                      showAll={linkMode || moveMode}
                      selectedId={linkFrom}
                      secondId={linkTo}
                      draggable={moveMode}
                      onMove={onNodeMove}
                      selectedEdge={editEdge}
                      onEdgeSelect={linkMode || moveMode ? undefined : selectEdge}
                    />
                  )}
                  {linkMode ? (
                    <div className="mt-2 space-y-1 rounded-lg bg-indigo-50 p-2 text-xs">
                      {!linkFrom && <p>① 関係の「元」になるキャラの丸をタップ</p>}
                      {linkFrom && !linkTo && (
                        <p>
                          「{characters.find((c) => c.id === linkFrom)?.name}」から → ② 相手の丸をタップ
                        </p>
                      )}
                      {linkFrom && linkTo && (
                        <>
                          <p>
                            {characters.find((c) => c.id === linkFrom)?.name} →{" "}
                            {characters.find((c) => c.id === linkTo)?.name}
                          </p>
                          <div className="flex gap-1">
                            <input
                              value={linkLabel}
                              onChange={(e) => setLinkLabel(e.target.value)}
                              placeholder="関係（例：幼なじみ／師弟／宿敵）"
                              className="flex-1 min-w-0 rounded border border-gray-300 px-2 py-1 text-sm"
                            />
                            <button
                              onClick={addRelation}
                              disabled={saving}
                              className="rounded bg-indigo-600 text-white px-3 py-1 disabled:opacity-40"
                            >
                              追加
                            </button>
                          </div>
                        </>
                      )}
                      <button
                        onClick={() => {
                          setLinkMode(false);
                          resetLink();
                        }}
                        className="text-gray-500 underline"
                      >
                        関係追加モードを終える
                      </button>
                    </div>
                  ) : moveMode ? (
                    <div className="mt-2 space-y-1 rounded-lg bg-amber-50 p-2 text-xs">
                      <p>丸をドラッグして好きな位置に動かせます（位置は自動で保存されます）</p>
                      <div className="flex gap-3">
                        <button onClick={resetLayout} disabled={saving} className="text-gray-600 underline">
                          ↺ 配置をリセット
                        </button>
                        <button onClick={() => setMoveMode(false)} className="text-gray-500 underline">
                          動かすモードを終える
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-gray-400 mt-1">
                      丸をタップで詳細、矢印やラベルをタップで関係の編集・削除
                    </p>
                  )}
                  {editEdge && !linkMode && !moveMode && (() => {
                    const from = characters.find((c) => c.id === editEdge.from);
                    const rel = from ? parseRel(from.relations ?? "[]")[editEdge.idx] : undefined;
                    if (!from || !rel) return null;
                    const to = characters.find((c) => c.id === rel.targetId);
                    return (
                      <div className="mt-2 space-y-1 rounded-lg bg-indigo-50 p-2 text-xs">
                        <p>
                          ✏️ {from.name} → {to?.name}
                        </p>
                        <div className="flex gap-1">
                          <input
                            value={editLabel}
                            onChange={(e) => setEditLabel(e.target.value)}
                            placeholder="関係（例：幼なじみ）"
                            className="flex-1 min-w-0 rounded border border-gray-300 px-2 py-1 text-sm"
                          />
                          <button
                            onClick={() => saveEdge(false)}
                            disabled={saving}
                            className="rounded bg-indigo-600 text-white px-3 py-1 disabled:opacity-40"
                          >
                            保存
                          </button>
                          <button
                            onClick={() => saveEdge(true)}
                            disabled={saving}
                            className="rounded border border-red-200 text-red-600 px-3 py-1 disabled:opacity-40"
                          >
                            削除
                          </button>
                        </div>
                        <button onClick={() => setEditEdge(null)} className="text-gray-500 underline">
                          閉じる
                        </button>
                      </div>
                    );
                  })()}
                  <div className="flex flex-wrap gap-2 mt-2">
                    {!linkMode && (
                      <button
                        onClick={() => {
                          setLinkMode(true);
                          setMoveMode(false);
                          setEditEdge(null);
                        }}
                        className="text-xs border border-indigo-200 text-indigo-700 rounded-lg px-3 py-1.5"
                      >
                        ➕ 図で関係を追加
                      </button>
                    )}
                    {!moveMode && (
                      <button
                        onClick={() => {
                          setMoveMode(true);
                          setLinkMode(false);
                          resetLink();
                          setEditEdge(null);
                        }}
                        className="text-xs border border-amber-300 text-amber-700 rounded-lg px-3 py-1.5"
                      >
                        ✋ 丸を動かす
                      </button>
                    )}
                    <button
                      onClick={saveImage}
                      className="text-xs border border-gray-300 text-gray-700 rounded-lg px-3 py-1.5"
                    >
                      🖼️ 画像として保存
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {form ? (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50/30 p-3 space-y-2">
              <p className="text-xs font-bold text-indigo-700">
                {form.id ? "✏️ キャラクターを編集" : "➕ 新しいキャラクター"}
              </p>
              <div className="flex items-center gap-3">
                {form.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={form.avatar} alt="" className="h-14 w-14 rounded-full object-cover border border-gray-200" />
                ) : (
                  <div className="h-14 w-14 rounded-full bg-gray-100 border border-gray-200 flex items-center justify-center text-gray-400 text-xs">
                    画像なし
                  </div>
                )}
                <div className="flex flex-col gap-1 text-xs">
                  <label className="cursor-pointer rounded-lg border border-indigo-200 text-indigo-700 px-3 py-1.5 text-center">
                    📷 画像を選ぶ
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        pickAvatar(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {form.avatar && (
                    <button
                      onClick={() => setForm({ ...form, avatar: "" })}
                      className="text-gray-500 underline"
                    >
                      画像を外す
                    </button>
                  )}
                </div>
              </div>
              <label className="block">
                <span className="text-xs font-bold text-gray-500">名前</span>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="例：ガルシア"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              </label>
              <div>
                <span className="text-xs font-bold text-gray-500">立ち位置</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  {ROLES.map((r) => (
                    <button
                      key={r}
                      onClick={() => setForm({ ...form, role: form.role === r ? "" : r })}
                      className={`text-xs rounded-full px-3 py-1 border ${
                        form.role === r
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-white text-gray-700 border-gray-200"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              {field("personality", "性格・口調", 2, "例：陽気だが執念深い。語尾は「〜だぜ」")}
              {field("appearance", "外見", 2, "例：長身、褐色の肌、左頬に傷")}
              {field("memo", "メモ（経歴・関係性など）", 3, "例：元保安官。主人公とは旧知の仲")}
              <div>
                <span className="text-xs font-bold text-gray-500">🔗 関係性（相手と一言）</span>
                {(() => {
                  const rels = parseRel(form.relations);
                  const others = characters.filter((o) => o.id !== form.id);
                  const setRels = (next: Relation[]) =>
                    setForm({ ...form, relations: JSON.stringify(next) });
                  return (
                    <div className="mt-1 space-y-1">
                      {rels.map((r, k) => (
                        <div key={k} className="flex items-center gap-1">
                          <select
                            value={r.targetId}
                            onChange={(e) =>
                              setRels(rels.map((x, j) => (j === k ? { ...x, targetId: e.target.value } : x)))
                            }
                            className="w-28 shrink-0 rounded border border-gray-300 bg-white px-1 py-1 text-sm"
                          >
                            {others.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.name}
                              </option>
                            ))}
                          </select>
                          <input
                            value={r.label}
                            onChange={(e) =>
                              setRels(rels.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)))
                            }
                            placeholder="例：幼なじみ／師弟／宿敵"
                            className="flex-1 min-w-0 rounded border border-gray-300 px-2 py-1 text-sm"
                          />
                          <button
                            onClick={() => setRels(rels.filter((_, j) => j !== k))}
                            aria-label="削除"
                            className="px-2 text-red-500"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                      {others.length === 0 ? (
                        <p className="text-xs text-gray-400">
                          関係を付ける相手がいません（キャラクターを2人以上登録すると使えます）
                        </p>
                      ) : (
                        <button
                          onClick={() => setRels([...rels, { targetId: others[0].id, label: "" }])}
                          className="text-xs border border-indigo-200 text-indigo-700 rounded-lg px-3 py-1"
                        >
                          ➕ 関係を追加
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={save}
                  disabled={saving || !form.name.trim()}
                  className="rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm disabled:opacity-40"
                >
                  💾 保存
                </button>
                <button
                  onClick={() => setForm(null)}
                  className="rounded-lg border border-gray-300 text-gray-600 px-4 py-2 text-sm"
                >
                  キャンセル
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setForm({ ...emptyForm })}
                  className="text-xs border border-indigo-200 text-indigo-700 rounded-lg px-3 py-1.5"
                >
                  ➕ キャラクターを追加
                </button>
                {characters.length > 0 && (
                  <button
                    onClick={exportJson}
                    className="text-xs border border-gray-300 text-gray-600 rounded-lg px-3 py-1.5"
                  >
                    ⬇️ 書き出し
                  </button>
                )}
                <label
                  className={`text-xs border border-gray-300 text-gray-600 rounded-lg px-3 py-1.5 ${
                    importing ? "opacity-40" : "cursor-pointer"
                  }`}
                >
                  {importing ? "読み込み中…" : "⬆️ 読み込み（追加）"}
                  <input
                    type="file"
                    accept="application/json,.json"
                    disabled={importing}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) importJson(f);
                    }}
                  />
                </label>
              </div>
              {notice && <p className="text-xs text-green-700">{notice}</p>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
