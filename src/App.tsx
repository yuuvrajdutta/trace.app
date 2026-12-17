
import { useEffect, useState } from "react";
import Prism from "prismjs";
import "prismjs/components/prism-json";
import "prismjs/themes/prism-tomorrow.css";
import "./App.css";
import { compareJson, type JsonChange } from "./jsonDiff";

type JsonResult = {
  output: string;
  error: string;
  line: number | null;
  column: number | null;
};

type Mode = "format" | "types" | "diff";
type OutputView = "raw" | "tree";

function describeJsonError(input: string, err: unknown): JsonResult {
  const message = err instanceof Error ? err.message : "Invalid JSON syntax";
  const position = message.match(/position\s+(\d+)/i);
  const lineColumn = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);

  let line: number | null = null;
  let column: number | null = null;

  if (position) {
    const index = Number(position[1]);
    const beforeError = input.slice(0, index);
    line = beforeError.split("\n").length;
    column = index - beforeError.lastIndexOf("\n");
  } else if (lineColumn) {
    line = Number(lineColumn[1]);
    column = Number(lineColumn[2]);
  }

  return { output: "", error: message, line, column };
}

function processJson(input: string, minified: boolean): JsonResult {
  if (!input.trim()) {
    return { output: "", error: "", line: null, column: null };
  }

  try {
    const parsed: unknown = JSON.parse(input);
    return {
      output: JSON.stringify(parsed, null, minified ? 0 : 2),
      error: "",
      line: null,
      column: null,
    };
  } catch (err) {
    return describeJsonError(input, err);
  }
}

function toPascalCase(value: string): string {
  const words = value.match(/[a-zA-Z0-9]+/g) ?? [];
  const name =
    words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("") ||
    "NestedObject";
  return /^\d/.test(name) ? `_${name}` : name;
}

type TypeContext = { interfaces: string[]; usedNames: Set<string> };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function reserveName(name: string, ctx: TypeContext): string {
  let candidate = name;
  let suffix = 2;
  while (ctx.usedNames.has(candidate)) {
    candidate = `${name}${suffix}`;
    suffix += 1;
  }
  ctx.usedNames.add(candidate);
  return candidate;
}

function isUnion(type: string): boolean {
  let depth = 0;
  for (let i = 0; i < type.length; i++) {
    const char = type[i];
    if (char === "(") depth++;
    else if (char === ")") depth--;
    else if (depth === 0 && type.startsWith(" | ", i)) return true;
  }
  return false;
}

function valueKind(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

// Builds one interface from every object seen at the same place, so arrays of
// objects produce a single merged interface (keys missing from some items
// become optional) instead of duplicate or conflicting declarations.
function inferInterface(
  objects: Record<string, unknown>[],
  name: string,
  ctx: TypeContext,
): string {
  const interfaceName = reserveName(name, ctx);
  const slot = ctx.interfaces.length;
  ctx.interfaces.push("");

  const fields = new Map<string, unknown[]>();
  for (const object of objects) {
    for (const [key, value] of Object.entries(object)) {
      const existing = fields.get(key);
      if (existing) existing.push(value);
      else fields.set(key, [value]);
    }
  }

  const lines: string[] = [];
  for (const [key, values] of fields) {
    const safeKey = /^[a-zA-Z_$][\w$]*$/.test(key) ? key : JSON.stringify(key);
    const optional = values.length < objects.length ? "?" : "";
    const type = inferUnion(values, toPascalCase(key), ctx);
    lines.push(`  ${safeKey}${optional}: ${type};`);
  }

  ctx.interfaces[slot] =
    lines.length > 0
      ? `interface ${interfaceName} {\n${lines.join("\n")}\n}`
      : `interface ${interfaceName} {}`;
  return interfaceName;
}

function inferUnion(values: unknown[], name: string, ctx: TypeContext): string {
  const order: string[] = [];
  const groups = new Map<string, unknown[]>();

  for (const value of values) {
    const kind = valueKind(value);
    const group = groups.get(kind);
    if (group) group.push(value);
    else {
      groups.set(kind, [value]);
      order.push(kind);
    }
  }

  return order
    .map((kind) => {
      const group = groups.get(kind) ?? [];
      if (kind === "object") {
        return inferInterface(group as Record<string, unknown>[], name, ctx);
      }
      if (kind === "array") {
        const items = (group as unknown[][]).flat();
        if (items.length === 0) return "unknown[]";
        const inner = inferUnion(items, `${name}Item`, ctx);
        return isUnion(inner) ? `(${inner})[]` : `${inner}[]`;
      }
      return kind;
    })
    .join(" | ");
}

function generateTypes(input: string, rootName: string): JsonResult {
  if (!input.trim()) {
    return { output: "", error: "", line: null, column: null };
  }

  try {
    const parsed: unknown = JSON.parse(input);
    const ctx: TypeContext = { interfaces: [], usedNames: new Set() };
    const safeRootName = toPascalCase(rootName);

    if (!isPlainObject(parsed)) ctx.usedNames.add(safeRootName);

    const rootType = inferUnion([parsed], safeRootName, ctx);

    if (!isPlainObject(parsed)) {
      ctx.interfaces.unshift(`type ${safeRootName} = ${rootType};`);
    }

    return {
      output: ctx.interfaces.join("\n\n"),
      error: "",
      line: null,
      column: null,
    };
  } catch (err) {
    return describeJsonError(input, err);
  }
}

const sampleJson = {
  project: "Trace",
  version: 1,
  active: true,
  stats: { users: 128, rating: 4.8 },
  features: ["Format", "Validate", "Minify"],
};

const originalDiff = {
  name: "Trace",
  version: 1,
  active: true,
  owner: { name: "Aarav", city: "Jaipur" },
};

const updatedDiff = {
  name: "Trace",
  version: 2,
  description: "JSON tools",
  owner: { name: "Aarav", city: "Delhi" },
};

function displayValue(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  return JSON.stringify(value) ?? "undefined";
}

function getJsonType(value: unknown): string {
  if (value === null) return "NULL";
  if (Array.isArray(value)) return "ARRAY";
  if (typeof value === "object") return "OBJECT";
  return typeof value === "string"
    ? "STRING"
    : typeof value === "number"
      ? "NUMBER"
      : typeof value === "boolean"
        ? "BOOLEAN"
        : "UNKNOWN";
}

function getChildPath(parentPath: string, key: string | number): string {
  if (typeof key === "number") {
    return `${parentPath}[${key}]`;
  }

  if (/^[a-zA-Z_$][\w$]*$/.test(key)) {
    return `${parentPath}.${key}`;
  }

  return `${parentPath}[${JSON.stringify(key)}]`;
}


function JsonTreeNode({
  value,
  nodeKey,
  path,
  depth = 0,
}: {
  value: unknown;
  nodeKey: string;
  path: string;
  depth?: number;
}) {
  const [expanded, setExpanded] = useState(depth < 2);
  const [pathCopied, setPathCopied] = useState(false);
  const [valueCopied, setValueCopied] = useState(false);

  const isArray = Array.isArray(value);
  const isObject =
    typeof value === "object" && value !== null && !isArray;
  const isBranch = isArray || isObject;

  const entries: [string | number, unknown][] = isArray
    ? value.map((item, index) => [index, item])
    : isObject
      ? Object.entries(value as Record<string, unknown>)
      : [];

  const type = getJsonType(value);

  async function copyValue() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(value, null, 2));
      setValueCopied(true);
      window.setTimeout(() => setValueCopied(false), 1200);
    } catch {
      // Clipboard access may be unavailable.
    }
  }

  async function copyPath() {
    try {
      await navigator.clipboard.writeText(path);
      setPathCopied(true);
      window.setTimeout(() => setPathCopied(false), 1200);
    } catch {
      // Clipboard access may be unavailable.
    }
  }

  function getPreview(): string {
    if (isArray) return `Array [${entries.length}]`;
    if (isObject) return `Object {${entries.length}}`;
    return displayValue(value);
  }

  return (
    <div className="json-tree-node">
      <div className="json-tree-row" style={{ paddingLeft: `${depth * 22}px` }}>
        {isBranch ? (
          <button
            className="tree-toggle"
            onClick={() => setExpanded((current) => !current)}
            aria-label={expanded ? "Collapse node" : "Expand node"}
            aria-expanded={expanded}
          >
            {expanded ? "−" : "+"}
          </button>
        ) : (
          <span className="tree-toggle-placeholder" />
        )}

        <span className="tree-key">{nodeKey}</span>

        <span className={`tree-type tree-type-${type.toLowerCase()}`}>
          {type}
        </span>

        <span className="tree-value">
          {isBranch && expanded ? "" : getPreview()}
        </span>

        <div
          className={`tree-actions ${pathCopied || valueCopied ? "path-copied" : ""}`}
        >
          <button className="tree-action" onClick={() => void copyPath()}>
            PATH ↗
          </button>
          <button className="tree-action" onClick={() => void copyValue()}>
            COPY ↗
          </button>
          {pathCopied && (
            <span className="path-copied-toast">PATH COPIED</span>
          )}
          {valueCopied && (
            <span className="path-copied-toast">VALUE COPIED</span>
          )}
        </div>
      </div>

      {isBranch && expanded && (
        <div className="json-tree-children">
          {entries.length > 0 ? (
            entries.map(([key, childValue]) => (
              <JsonTreeNode
                key={`${path}-${String(key)}`}
                value={childValue}
                nodeKey={String(key)}
                path={getChildPath(path, key)}
                depth={depth + 1}
              />
            ))
          ) : (
            <div
              className="tree-empty"
              style={{ paddingLeft: `${(depth + 1) * 22 + 24}px` }}
            >
              EMPTY {isArray ? "ARRAY" : "OBJECT"}
            </div>
          )}
        </div>
      )}
    </div>
  );
}


function JsonTree({ value }: { value: unknown }) {
  return (
    <div className="json-tree">
      <div className="tree-root-label">ROOT / $</div>
      <JsonTreeNode
        value={value}
        nodeKey="$"
        path="$"
        depth={0}
      />
    </div>
  );
}

function DiffResults({ changes }: { changes: JsonChange[] }) {
  if (changes.length === 0) {
    return (
      <p className="empty-state">
        No differences found. Both documents match.
      </p>
    );
  }

  return (
    <div className="diff-results">
      {changes.map((change, index) => (
        <article
          className={`diff-item diff-${change.kind}`}
          key={`${change.path}-${index}`}
        >
          <div className="diff-item-header">
            <span className="diff-kind">
              {change.kind === "added"
                ? "+ ADDED"
                : change.kind === "removed"
                  ? "− REMOVED"
                  : "~ MODIFIED"}
            </span>
            <code className="diff-path">{change.path}</code>
          </div>

          {change.kind === "added" ? (
            <pre className="diff-value">+ {displayValue(change.after)}</pre>
          ) : change.kind === "removed" ? (
            <pre className="diff-value">− {displayValue(change.before)}</pre>
          ) : (
            <>
              <pre className="diff-value">− {displayValue(change.before)}</pre>
              <pre className="diff-value">+ {displayValue(change.after)}</pre>
            </>
          )}
        </article>
      ))}
    </div>
  );
}

export default function App() {
  const [input, setInput] = useState("");
  const [minified, setMinified] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<Mode>("format");
  const [outputView, setOutputView] = useState<OutputView>("raw");
  const [rootName, setRootName] = useState("Root");
  const [original, setOriginal] = useState("");
  const [updated, setUpdated] = useState("");
  const [showWelcome, setShowWelcome] = useState(true);
  const [welcomeClosing, setWelcomeClosing] = useState(false);
  const [modeDirection, setModeDirection] = useState<"from-left" | "from-right">("from-right");

  function handleEnterTrace() {
    if (welcomeClosing) return;

    setWelcomeClosing(true);

    window.setTimeout(() => {
      setShowWelcome(false);
      setWelcomeClosing(false);
    }, 450);
  }

  const result =
    mode === "format"
      ? processJson(input, minified)
      : mode === "types"
        ? generateTypes(input, rootName)
        : { output: "", error: "", line: null, column: null };

  const highlighted = result.output
    ? Prism.highlight(result.output, Prism.languages.json, "json")
    : "";

  let parsedJson: unknown = null;

  if (mode === "format" && result.output) {
    parsedJson = JSON.parse(result.output);
  }

  let diffChanges: JsonChange[] = [];
  let diffError = "";

  if (mode === "diff" && original.trim() && updated.trim()) {
    try {
      const parsedOriginal: unknown = JSON.parse(original);
      const parsedUpdated: unknown = JSON.parse(updated);
      diffChanges = compareJson(parsedOriginal, parsedUpdated);
    } catch (err) {
      diffError =
        err instanceof Error ? err.message : "Invalid JSON syntax";
    }
  } else if (mode === "diff" && (original.trim() || updated.trim())) {
    diffError = "Enter valid JSON in both input panels to compare them.";
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const modifier = event.ctrlKey || event.metaKey;
      if (!modifier) return;

      if (event.key === "Enter" && mode !== "diff") {
        event.preventDefault();
        setMinified(false);
      }

      if (event.shiftKey && event.key.toLowerCase() === "c") {
        event.preventDefault();

        const current =
          mode === "format"
            ? processJson(input, minified)
            : mode === "types"
              ? generateTypes(input, rootName)
              : null;

        if (current?.output) {
          void navigator.clipboard
            .writeText(current.output)
            .then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            })
            .catch(() => setCopied(false));
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [input, minified, mode, rootName]);

  function loadSample() {
    setInput(JSON.stringify(sampleJson, null, 2));
    setOriginal(JSON.stringify(originalDiff, null, 2));
    setUpdated(JSON.stringify(updatedDiff, null, 2));
    setMinified(false);
    setCopied(false);
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  function clearInput() {
    setInput("");
    setOriginal("");
    setUpdated("");
    setCopied(false);
  }

  function changeMode(nextMode: Mode) {
    if (nextMode === mode) return;

    const modes: Mode[] = ["format", "types", "diff"];
    const direction =
      modes.indexOf(nextMode) > modes.indexOf(mode)
        ? "from-right"
        : "from-left";

    setModeDirection(direction);
    setMode(nextMode);
    setCopied(false);
  }

  function swapDiffInputs() {
    setOriginal(updated);
    setUpdated(original);
  }

  return (
    <main className="app">
      {showWelcome && (
        <div
          className={`welcome-overlay ${
            welcomeClosing ? "welcome-closing" : ""
          }`}
        >
          <section
            className="welcome-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="welcome-title"
          >
            <header className="welcome-header">
              <span className="welcome-brand">
                trace<span>.</span>
              </span>
              <span className="welcome-index">FIELD GUIDE / 001</span>
            </header>

            <div className="welcome-intro">
              <p className="welcome-eyebrow">YOUR JSON WORKBENCH</p>
              <h2 id="welcome-title">
                LESS GUESSING.
                <br />
                <span>MORE UNDERSTANDING.</span>
              </h2>
              <p>A quick guide to what Trace does and how to use it.</p>
            </div>

            <div className="welcome-features">
              <article>
                <span>01 / FORMAT</span>
                <p>Format, validate, and minify JSON.</p>
              </article>
              <article>
                <span>02 / TYPES</span>
                <p>Generate TypeScript interfaces from JSON.</p>
              </article>
              <article>
                <span>03 / DIFF</span>
                <p>Compare two documents and find changes.</p>
              </article>
              <article>
                <span>04 / PRIVACY</span>
                <p>Your JSON is processed locally in your browser.</p>
              </article>
            </div>

            <div className="welcome-instructions">
              <strong>HOW TO USE TRACE</strong>
              <p>
                Choose a mode → Paste your JSON → Inspect the result → Copy
                what you need.
              </p>
            </div>

            <button
              className="welcome-enter"
              onClick={handleEnterTrace}
              autoFocus
            >
              ENTER TRACE <span>↗</span>
            </button>

            <footer className="welcome-footer">
              TRACE / BUILT FOR THE DETAILS
            </footer>
          </section>
        </div>
      )}

      <nav className="navbar">
        <a className="brand" href="/">
          <span className="brand-icon">⌘</span>
          trace<span className="dot">.</span>
        </a>
        <span className="nav-label">DEVELOPER TOOLKIT / 001</span>
      </nav>

      <section className="hero">
        <p className="eyebrow">JSON / INSPECTION TOOL</p>
        <h1>
          JSON, WITHOUT
          <br />
          THE NOISE<span>.</span>
        </h1>
        <p className="subtitle">
          Format. Validate. Generate types.
          <br />
          Your data stays in your browser.
        </p>
      </section>

      <div className="mode-switch" role="group" aria-label="Tool mode">
        <button
          className={`mode-button ${mode === "format" ? "mode-active" : ""}`}
          onClick={() => changeMode("format")}
        >
          01 / FORMAT JSON
        </button>
        <button
          className={`mode-button ${mode === "types" ? "mode-active" : ""}`}
          onClick={() => changeMode("types")}
        >
          02 / GENERATE TYPES
        </button>
        <button
          className={`mode-button ${mode === "diff" ? "mode-active" : ""}`}
          onClick={() => changeMode("diff")}
        >
          03 / DIFF JSON
        </button>
      </div>

      {mode === "types" && (
        <div className="type-options">
          <label htmlFor="root-name">ROOT INTERFACE NAME</label>
          <input
            id="root-name"
            value={rootName}
            onChange={(event) => {
              setRootName(event.target.value);
              setCopied(false);
            }}
            placeholder="Root"
          />
          <span>Example: User, Product, ApiResponse</span>
        </div>
      )}

      {mode === "diff" ? (
        <section
          key={mode}
          className={`diff-workspace mode-transition ${modeDirection}`}
        >
          <>
            <div className="panel">
              <div className="panel-header">
                <span>A.JSON / ORIGINAL</span>
                <span className="output-label">BASELINE</span>
              </div>
              <textarea
                value={original}
                onChange={(event) => setOriginal(event.target.value)}
                placeholder={'Paste original JSON...\n\n{ "version": 1 }'}
                spellCheck={false}
                aria-label="Original JSON"
              />
              <div className="panel-footer">
                <span>{original.length} characters</span>
                <button className="text-button" onClick={() => setOriginal("")}>
                  CLEAR
                </button>
              </div>
            </div>

            <div className="panel">
              <div className="panel-header">
                <span>B.JSON / UPDATED</span>
                <span className="output-label">COMPARISON</span>
              </div>
              <textarea
                value={updated}
                onChange={(event) => setUpdated(event.target.value)}
                placeholder={'Paste updated JSON...\n\n{ "version": 2 }'}
                spellCheck={false}
                aria-label="Updated JSON"
              />
              <div className="panel-footer">
                <span>{updated.length} characters</span>
                <button className="text-button" onClick={() => setUpdated("")}>
                  CLEAR
                </button>
              </div>
            </div>
          </>

          <div className="diff-actions">
            <button className="text-button" onClick={loadSample}>
              LOAD EXAMPLE
            </button>
            <button className="text-button" onClick={swapDiffInputs}>
              SWAP A ↔ B
            </button>
            <button className="text-button" onClick={clearInput}>
              CLEAR BOTH
            </button>
          </div>

          <section className="diff-summary">
            <div className="panel-header">
              <span>DIFF / RESULTS</span>
              <span className="output-label">
                {diffError
                  ? "CHECK INPUT"
                  : !original.trim() || !updated.trim()
                    ? "AWAITING INPUT"
                    : `${diffChanges.length} CHANGE${diffChanges.length === 1 ? "" : "S"}`}
              </span>
            </div>

            {diffError ? (
              <div className="diff-message error">
                <p className="error-title">Cannot compare JSON</p>
                <p>{diffError}</p>
              </div>
            ) : !original.trim() || !updated.trim() ? (
              <p className="empty-state diff-message">
                Paste both documents above, or load the example to try it.
              </p>
            ) : (
              <>
                <div className="diff-counts">
                  <span className="count-added">
                    + {diffChanges.filter((item) => item.kind === "added").length} added
                  </span>
                  <span className="count-removed">
                    − {diffChanges.filter((item) => item.kind === "removed").length} removed
                  </span>
                  <span className="count-modified">
                    ~ {diffChanges.filter((item) => item.kind === "modified").length} modified
                  </span>
                </div>
                <DiffResults changes={diffChanges} />
                <div className="panel-footer">
                  <span>PATHS IDENTIFY EACH CHANGE</span>
                  <button
                    className="text-button"
                    onClick={() =>
                      void copyText(
                        diffChanges
                          .map(
                            (item) =>
                              `${item.kind.toUpperCase()} ${item.path}: ${
                                item.kind === "added"
                                  ? displayValue(item.after)
                                  : item.kind === "removed"
                                    ? displayValue(item.before)
                                    : `${displayValue(item.before)} -> ${displayValue(item.after)}`
                              }`,
                          )
                          .join("\n"),
                      )
                    }
                    disabled={diffChanges.length === 0}
                  >
                    {copied ? "COPIED ✓" : "COPY SUMMARY ↗"}
                  </button>
                </div>
              </>
            )}
          </section>
        </section>
      ) : (
        <section
          key={mode}
          className={`workspace mode-transition ${modeDirection}`}
        >
          <div className="panel">
            <div className="panel-header">
              <span>INPUT.JSON</span>
              <span className="output-label">EDITABLE</span>
            </div>
            <textarea
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                setCopied(false);
              }}
              placeholder={'Paste your JSON here...\n\n{ "hello": "world" }'}
              spellCheck={false}
              aria-label="JSON input"
            />
            <div className="panel-footer">
              <span>{input.length} characters</span>
              <div className="panel-actions">
                <button className="text-button" onClick={loadSample}>
                  SAMPLE
                </button>
                <button className="text-button" onClick={clearInput}>
                  CLEAR
                </button>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <span>{mode === "format" ? "OUTPUT.JSON" : "OUTPUT.TS"}</span>

              {mode === "format" ? (
                <div className="output-view-switch">
                  <button
                    className={`text-button ${outputView === "tree" ? "view-active" : ""}`}
                    onClick={() => setOutputView("tree")}
                  >
                    TREE
                  </button>
                  <button
                    className={`text-button ${outputView === "raw" ? "view-active" : ""}`}
                    onClick={() => setOutputView("raw")}
                  >
                    RAW
                  </button>
                </div>
              ) : (
                <span
                  className={`status-dot ${
                    result.error
                      ? "status-error"
                      : result.output
                        ? "status-valid"
                        : ""
                  }`}
                >
                  {result.error ? "INVALID" : result.output ? "READY" : "PREVIEW"}
                </span>
              )}
            </div>

            <div className={`preview ${result.error ? "error" : ""}`}>
              {result.error ? (
                <div>
                  <p className="error-title">
                    {mode === "format"
                      ? "JSON syntax error"
                      : "Cannot generate types"}
                  </p>
                  <p>{result.error}</p>
                  {result.line !== null && (
                    <p className="error-location">
                      Line {result.line}, column {result.column}
                    </p>
                  )}
                </div>
              ) : result.output ? (
                mode === "format" ? (
                  outputView === "tree" ? (
                    <JsonTree value={parsedJson} />
                  ) : (
                    <pre className="json-output">
                      <code
                        className="language-json"
                        dangerouslySetInnerHTML={{ __html: highlighted }}
                      />
                    </pre>
                  )
                ) : (
                  <pre className="json-output type-output">
                    <code>{result.output}</code>
                  </pre>
                )
              ) : (
                <p className="empty-state">
                  {mode === "format"
                    ? "Your formatted output will appear here."
                    : "Your generated TypeScript interfaces will appear here."}
                </p>
              )}
            </div>

            <div className="panel-footer">
              <span>
                {result.error
                  ? "CHECK YOUR SYNTAX"
                  : result.output
                    ? "READY TO USE"
                    : "AWAITING INPUT"}
              </span>
              <div className="panel-actions">
                {mode === "format" && (
                  <button
                    className="text-button"
                    onClick={() => setMinified((current) => !current)}
                    disabled={!result.output}
                  >
                    {minified ? "FORMAT" : "MINIFY"}
                  </button>
                )}
                <button
                  className="text-button"
                  onClick={() => void copyText(result.output)}
                  disabled={!result.output}
                >
                  {copied ? "COPIED ✓" : "COPY ↗"}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      <footer className="footer">
        <span>TRACE / BUILT FOR THE DETAILS</span>
        <span>100% CLIENT-SIDE</span>
      </footer>
    </main>
  );
}
