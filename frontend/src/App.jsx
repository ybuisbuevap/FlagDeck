
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  useState
} from "react";

import { io } from "socket.io-client";
import { API_URL, getToken, setToken, gql } from "./api.js";
import { useGuard } from "./hooks/useGuard.js";

import Login from "./pages/Login.jsx";
import FlagsView from "./pages/Flags.jsx";
import KeysView from "./pages/Keys.jsx";
import AuditView from "./pages/Audit.jsx";

import "./preview.css";


// ================= DEMO SHOP CONFIG =================

const DEMO_SHOP_URL =
  import.meta.env.VITE_DEMO_SHOP_URL ||
  (
    import.meta.env.DEV
      ? "http://localhost:3000"
      : "https://flagdeck-demo-shop.onrender.com"
  );

const DEMO_SCOPE = "default:production";

const environments = [
  {
    id: "development",
    name: "Development",
    description: "Development environment",
    color: "#3b82f6"
  },
  {
    id: "staging",
    name: "Staging",
    description: "Pre-production testing",
    color: "#f59e0b"
  },
  {
    id: "production",
    name: "Production",
    description: "Live environment",
    color: "#22c55e"
  }
];


// ================= ICONS =================

function Icon({ name, size = 18 }) {
  const paths = {
    folder: (
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
    ),

    layers: (
      <>
        <path d="m12 3 9 5-9 5-9-5 9-5Z" />
        <path d="m3 12 9 5 9-5" />
        <path d="m3 16 9 5 9-5" />
      </>
    ),

    plus: (
      <path d="M12 5v14M5 12h14" />
    ),

    pencil: (
      <>
        <path d="m16 3 5 5-12 12-6 1 1-6Z" />
        <path d="m14 5 5 5" />
      </>
    ),

    chevrons: (
      <>
        <path d="m8 9 4-4 4 4" />
        <path d="m8 15 4 4 4-4" />
      </>
    ),

    check: (
      <path d="m5 12 4 4L19 6" />
    ),

    moon: (
      <path d="M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z" />
    ),

    sun: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2" />
        <path d="M2 12h2M20 12h2" />
        <path d="m4.93 4.93 1.42 1.42" />
        <path d="m17.65 17.65 1.42 1.42" />
        <path d="m4.93 19.07 1.42-1.42" />
        <path d="m17.65 6.35 1.42-1.42" />
      </>
    ),

    external: (
      <>
        <path d="M13 5h6v6" />
        <path d="m19 5-9 9" />
        <path d="M19 13v6H5V5h6" />
      </>
    ),

    panel: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M14 4v16" />
      </>
    ),

    close: (
      <path d="m6 6 12 12M18 6 6 18" />
    ),

    refresh: (
      <>
        <path d="M20 7v5h-5" />
        <path d="M4 17v-5h5" />
        <path d="M6 8a7 7 0 0 1 12-2l2 6" />
        <path d="M4 12l2 6a7 7 0 0 0 12-2" />
      </>
    )
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}


// ================= THEME BUTTON =================

function ThemeButton({ theme, onToggle }) {
  let icon = "moon";
  let label = "Switch to dark mode";

  if (theme === "dark") {
    icon = "sun";
    label = "Switch to light mode";
  }

  return (
    <button
      type="button"
      className="theme-toggle"
      title={label}
      aria-label={label}
      onClick={onToggle}
    >
      <Icon name={icon} size={19} />
    </button>
  );
}


// ================= CUSTOM DROPDOWN =================

function Dropdown({
  label,
  value,
  options,
  onChange,
  disabled,
  type
}) {
  const [open, setOpen] = useState(false);

  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const optionRefs = useRef([]);
  const initialIndex = useRef(0);

  const listId = useId();
  const labelId = useId();
  const valueId = useId();

  const selected = options.find(
    option => option.id === value
  );

  useEffect(() => {
    function handleOutsideClick(e) {
      if (
        rootRef.current &&
        !rootRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener(
      "pointerdown",
      handleOutsideClick
    );

    return () => {
      document.removeEventListener(
        "pointerdown",
        handleOutsideClick
      );
    };
  }, []);

  useEffect(() => {
    if (open && !disabled) {
      optionRefs.current[initialIndex.current]?.focus();
    }
  }, [open, disabled]);

  useEffect(() => {
    if (disabled) {
      setOpen(false);
    }
  }, [disabled]);

  function openMenu(index) {
    if (disabled || !options.length) return;

    initialIndex.current = index;
    setOpen(true);
  }

  function selectOption(option) {
    if (disabled) return;

    onChange(option.id);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleTriggerKey(e) {
    if (
      e.key === "ArrowDown" ||
      e.key === "ArrowUp"
    ) {
      e.preventDefault();

      let index = options.findIndex(
        option => option.id === value
      );

      if (index < 0) {
        index = 0;
      }

      openMenu(index);
    }
  }

  function handleOptionKey(e, index) {
    let nextIndex = index;

    if (e.key === "ArrowDown") {
      nextIndex = (index + 1) % options.length;

    } else if (e.key === "ArrowUp") {
      nextIndex =
        (index - 1 + options.length) % options.length;

    } else if (e.key === "Home") {
      nextIndex = 0;

    } else if (e.key === "End") {
      nextIndex = options.length - 1;

    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
      return;

    } else {
      return;
    }

    e.preventDefault();
    optionRefs.current[nextIndex]?.focus();
  }

  let iconName = "folder";

  if (type === "environment") {
    iconName = "layers";
  }

  return (
    <div
      className="workspace-field"
      ref={rootRef}
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false);
        }
      }}
    >
      <span id={labelId} className="workspace-label">
        {label}
      </span>

      <div className="dropdown">

        <button
          ref={triggerRef}
          type="button"
          className={`dropdown-trigger ${open ? "opened" : ""}`}
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-labelledby={`${labelId} ${valueId}`}
          onKeyDown={handleTriggerKey}
          onClick={() => {
            if (open) {
              setOpen(false);
            } else {
              const index = options.findIndex(
                option => option.id === value
              );

              openMenu(Math.max(0, index));
            }
          }}
        >
          <span className={`dropdown-icon ${type}`}>
            <Icon name={iconName} size={20} />
          </span>

          <span className="dropdown-value">

            <span
              className="dropdown-name"
              id={valueId}
            >
              {selected?.color && (
                <span
                  className="env-dot"
                  style={{ background: selected.color }}
                />
              )}

              {selected?.name || "Select project"}
            </span>

            <span className="dropdown-description">
              {selected?.description ||
                selected?.id ||
                "No project selected"}
            </span>

          </span>

          <span className="dropdown-arrow">
            <Icon name="chevrons" size={17} />
          </span>

        </button>

        {open && !disabled && (
          <div
            className="dropdown-menu"
            id={listId}
            role="listbox"
            aria-labelledby={labelId}
          >
            <div
              className="dropdown-menu-heading"
              aria-hidden="true"
            >
              {type === "project"
                ? "YOUR PROJECTS"
                : "ENVIRONMENTS"}
            </div>

            {options.map((option, index) => (
              <button
                key={option.id}
                ref={element => {
                  optionRefs.current[index] = element;
                }}
                type="button"
                role="option"
                aria-selected={value === option.id}
                tabIndex={-1}
                className={`dropdown-option ${
                  value === option.id ? "selected" : ""
                }`}
                onClick={() => selectOption(option)}
                onKeyDown={e =>
                  handleOptionKey(e, index)
                }
              >
                <span className="option-icon">
                  {option.color ? (
                    <span
                      className="env-dot"
                      style={{ background: option.color }}
                    />
                  ) : (
                    <Icon name="folder" size={18} />
                  )}
                </span>

                <span className="option-text">

                  <span className="option-name">
                    {option.name}
                  </span>

                  <span className="option-description">
                    {option.description || option.id}
                  </span>

                </span>

                {value === option.id && (
                  <span className="option-check">
                    <Icon name="check" size={18} />
                  </span>
                )}

              </button>
            ))}

          </div>
        )}

      </div>
    </div>
  );
}


// ================= LIVE DEMO PREVIEW =================

function DemoPreview({
  width,
  onResize,
  onClose
}) {
  const [frameVersion, setFrameVersion] = useState(0);
  const [resizing, setResizing] = useState(false);

  const drawerRef = useRef(null);
  const closeRef = useRef(null);
  const dragRef = useRef(null);

  useEffect(() => {
    closeRef.current?.focus();

    function handleEscape(e) {
      if (e.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener(
      "keydown",
      handleEscape
    );

    return () => {
      document.removeEventListener(
        "keydown",
        handleEscape
      );
    };
  }, [onClose]);

  function clampWidth(value) {
    return Math.min(640, Math.max(320, value));
  }

  function startResize(e) {
    if (e.button !== 0) return;

    e.preventDefault();

    dragRef.current = {
      x: e.clientX,
      width: drawerRef.current.getBoundingClientRect().width
    };

    e.currentTarget.setPointerCapture(e.pointerId);
    setResizing(true);
  }

  function moveResize(e) {
    if (!dragRef.current) return;

    const difference =
      dragRef.current.x - e.clientX;

    const nextWidth =
      dragRef.current.width + difference;

    onResize(clampWidth(nextWidth));
  }

  function stopResize(e) {
    dragRef.current = null;
    setResizing(false);

    if (
      e.currentTarget.hasPointerCapture(e.pointerId)
    ) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }

  function resizeWithKeyboard(e) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      onResize(clampWidth(width + 24));
    }

    if (e.key === "ArrowRight") {
      e.preventDefault();
      onResize(clampWidth(width - 24));
    }

    if (e.key === "Home") {
      e.preventDefault();
      onResize(320);
    }

    if (e.key === "End") {
      e.preventDefault();
      onResize(640);
    }
  }

  return (
    <aside
      ref={drawerRef}
      id="demo-preview"
      aria-label="Live demo shop preview"
      className={`preview-drawer ${
        resizing ? "resizing" : ""
      }`}
    >

      {/* RESIZE HANDLE */}

      <div
        className="preview-resize-handle"
        role="separator"
        tabIndex={0}
        aria-label="Resize live preview"
        aria-orientation="vertical"
        aria-valuemin={320}
        aria-valuemax={640}
        aria-valuenow={width}
        title="Drag to resize preview"
        onPointerDown={startResize}
        onPointerMove={moveResize}
        onPointerUp={stopResize}
        onPointerCancel={stopResize}
        onLostPointerCapture={() => {
          dragRef.current = null;
          setResizing(false);
        }}
        onKeyDown={resizeWithKeyboard}
      >
        <span />
      </div>

      {/* PREVIEW HEADER */}

      <div className="preview-header">

        <div className="preview-heading">

          <div className="preview-title">
            <Icon name="panel" size={18} />
            <strong>Live Preview</strong>
          </div>

          <div className="preview-scope">
            <span className="preview-dot" />
            Default · Production
          </div>

        </div>

        <div className="preview-actions">

          <button
            type="button"
            className="preview-icon-button"
            title="Reload preview"
            aria-label="Reload preview"
            onClick={() => {
              setFrameVersion(v => v + 1);
            }}
          >
            <Icon name="refresh" size={17} />
          </button>

          <a
            className="preview-icon-button"
            href={DEMO_SHOP_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="Open demo shop in new tab"
            aria-label="Open demo shop in new tab"
          >
            <Icon name="external" size={17} />
          </a>

          <button
            ref={closeRef}
            type="button"
            className="preview-icon-button"
            title="Close preview"
            aria-label="Close preview"
            onClick={onClose}
          >
            <Icon name="close" size={20} />
          </button>

        </div>

      </div>

      {/* INFORMATION */}

      <div className="preview-info">
        Change a feature flag to see its effect on
        the actual demo shop.
      </div>

      {/* REAL DEMO SHOP */}

      <div className="preview-frame-container">

        <iframe
          key={frameVersion}
          className="preview-frame"
          src={DEMO_SHOP_URL}
          title="FlagDeck demo shop"
          referrerPolicy="no-referrer"
        />

      </div>

      {/* FOOTER */}

      <div className="preview-footer">
        <span className="preview-dot" />
        Powered by the FlagDeck SDK
      </div>

    </aside>
  );
}


// ================= APP =================

export default function App() {
  const [authed, setAuthed] = useState(
    Boolean(getToken())
  );

  const [theme, setTheme] = useState(() => {
    try {
      const savedTheme = localStorage.getItem(
        "flagdeck-theme"
      );

      if (savedTheme === "dark") {
        return "dark";
      }
    } catch {
      // Use light mode if storage is unavailable.
    }

    return "light";
  });

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;

    try {
      localStorage.setItem(
        "flagdeck-theme",
        theme
      );
    } catch {
      // Theme switching still works without storage.
    }

  }, [theme]);

  function toggleTheme() {
    setTheme(current => {
      if (current === "dark") {
        return "light";
      }

      return "dark";
    });
  }

  const signOut = useCallback(() => {
    setToken(null);
    setAuthed(false);
  }, []);

  if (authed) {
    return (
      <Dashboard
        onAuthLost={signOut}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <>
      <div className="login-theme">
        <ThemeButton
          theme={theme}
          onToggle={toggleTheme}
        />
      </div>

      <Login onDone={() => setAuthed(true)} />
    </>
  );
}


// ================= DASHBOARD =================

function Dashboard({
  onAuthLost,
  theme,
  onToggleTheme
}) {
  const [view, setView] = useState("flags");
  const [live, setLive] = useState(false);
  const [version, setVersion] = useState(null);
  const [tick, setTick] = useState(0);

  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState("default");
  const [env, setEnv] = useState("production");

  const [editing, setEditing] = useState(null);
  const [name, setName] = useState("");
  const [id, setId] = useState("");

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(420);

  const previewButtonRef = useRef(null);

  const guard = useGuard(onAuthLost);
  const scope = `${project}:${env}`;

  const previewAvailable = scope === DEMO_SCOPE;

  const showingPreview =
    previewOpen &&
    previewAvailable &&
    view === "flags";

  const closePreview = useCallback(() => {
    setPreviewOpen(false);

    requestAnimationFrame(() => {
      previewButtonRef.current?.focus();
    });
  }, []);


  // ================= LOAD PROJECTS =================

  const loadProjects = useCallback(async () => {
    try {
      const data = await gql(
        "{ projects { id name } }"
      );

      setProjects(data.projects);

    } catch (err) {
      setError(guard(err));
    }
  }, [guard]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);


  // ================= SOCKET CONNECTION =================

  useEffect(() => {
    setVersion(null);
    setLive(false);

    const socket = io(API_URL, {
      auth: {
        token: getToken()
      }
    });

    socket.on("connect", () => {
      setLive(true);
      setTick(t => t + 1);
    });

    socket.on("disconnect", () => {
      setLive(false);
    });

    socket.on("connect_error", () => {
      setLive(false);
    });

    socket.on(
      "flags:changed",
      ({ version: v, scope: changed }) => {
        if (changed !== scope) return;

        setVersion(old => Math.max(old ?? 0, v));
        setTick(t => t + 1);
      }
    );

    return () => socket.close();

  }, [scope]);


  // ================= SAVE PROJECT =================

  async function saveProject(e) {
    e.preventDefault();

    setError("");
    setBusy(true);

    try {
      let query;

      if (editing === "new") {
        query = `
          mutation($id: ID!, $name: String!) {
            createProject(id: $id, name: $name) {
              id
              name
            }
          }
        `;
      } else {
        query = `
          mutation($id: ID!, $name: String!) {
            renameProject(id: $id, name: $name) {
              id
              name
            }
          }
        `;
      }

      const data = await gql(query, {
        id,
        name
      });

      const saved =
        data.createProject || data.renameProject;

      setProjects(old =>
        [
          ...old.filter(p => p.id !== saved.id),
          saved
        ].sort((a, b) =>
          a.name.localeCompare(b.name)
        )
      );

      setProject(saved.id);
      setEditing(null);
      setPreviewOpen(false);

      if (data.createProject) {
        setEnv("development");
        setView("flags");
      }

    } catch (err) {
      setError(guard(err));

    } finally {
      setBusy(false);
    }
  }

  function newProject() {
    setEditing("new");
    setName("");
    setId("");
    setError("");
  }

  function renameProject() {
    setEditing("rename");
    setId(project);

    setName(
      projects.find(p => p.id === project)?.name || ""
    );

    setError("");
  }


  // ================= UI =================

  return (
    <>
      <header className="bar">

        <strong className="brand">
          FlagDeck
        </strong>

        <nav>

          {[
            ["flags", "Flags"],
            ["keys", "SDK keys"],
            ["audit", "Audit logs"]
          ].map(([key, label]) => (
            <button
              key={key}
              className={view === key ? "tab on" : "tab"}
              onClick={() => {
                setView(key);

                if (key !== "flags") {
                  setPreviewOpen(false);
                }
              }}
            >
              {label}
            </button>
          ))}

          <a
            className="tab demo-shop-link"
            href={DEMO_SHOP_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            Demo Shop
            <Icon name="external" size={15} />
          </a>

        </nav>

        <div className="navbar-right">

          <ThemeButton
            theme={theme}
            onToggle={onToggleTheme}
          />

          <div
            className="status"
            title="Live updates from the server"
          >
            <span
              className={live ? "dot live" : "dot"}
            />

            {live ? "Live" : "Offline"}

            {version != null && (
              <span className="ver">
                v{version}
              </span>
            )}

            <button
              className="link"
              onClick={onAuthLost}
            >
              Sign out
            </button>

          </div>

        </div>

      </header>

      <main
        className={
          showingPreview
            ? "dashboard-main preview-open"
            : "dashboard-main"
        }
      >

        {/* ================= WORKSPACE ================= */}

        <section
          className="scopebar"
          aria-label="Project and environment"
        >

          <div className="workspace-header">

            <div className="workspace-heading">

              <h2>Workspace</h2>

              <p>
                Manage your project and environment
              </p>

            </div>

            <div className="workspace-actions">

              <button
                className="secondary workspace-button"
                disabled={
                  busy ||
                  !projects.some(p => p.id === project)
                }
                onClick={renameProject}
              >
                <Icon name="pencil" size={16} />
                Rename
              </button>

              <button
                className="primary workspace-button"
                disabled={busy}
                onClick={newProject}
              >
                <Icon name="plus" size={18} />
                New project
              </button>

            </div>

          </div>

          <div className="workspace-divider" />

          <div className="workspace-selectors">

            <Dropdown
              label="PROJECT"
              type="project"
              value={project}
              options={projects}
              disabled={busy || !projects.length}
              onChange={value => {
                setProject(value);
                setEditing(null);
                setPreviewOpen(false);
              }}
            />

            <Dropdown
              label="ENVIRONMENT"
              type="environment"
              value={env}
              options={environments}
              disabled={busy}
              onChange={value => {
                setEnv(value);
                setPreviewOpen(false);
              }}
            />

          </div>


          {/* ================= PROJECT FORM ================= */}

          {editing && (
            <form
              className="create projectform"
              onSubmit={saveProject}
            >

              <div className="projectform-heading">
                {editing === "new"
                  ? "Create a new project"
                  : "Rename project"}
              </div>

              <input
                aria-label="Project ID"
                placeholder="shop-app"
                value={id}
                onChange={e => setId(e.target.value)}
                disabled={editing === "rename" || busy}
                required
                maxLength={40}
              />

              <input
                aria-label="Project name"
                placeholder="Shop app"
                value={name}
                onChange={e => setName(e.target.value)}
                maxLength={80}
                disabled={busy}
                required
              />

              <button disabled={busy}>
                {busy ? "Saving…" : "Save project"}
              </button>

              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setEditing(null)}
              >
                Cancel
              </button>

            </form>
          )}

        </section>


        {/* ================= ERROR ================= */}

        {error && (
          <p className="error" role="alert">
            {error}{" "}

            <button
              className="link"
              onClick={loadProjects}
            >
              Reload projects
            </button>
          </p>
        )}


        {/* ================= PAGES ================= */}

        {projects.some(p => p.id === project) && (
          <>

            {view === "flags" && (

              <div
                className={
                  showingPreview
                    ? "flags-layout with-preview"
                    : "flags-layout"
                }
                style={{
                  "--preview-width": `${previewWidth}px`
                }}
              >

                <div className="flags-content">

                  <FlagsView
                    key={scope}
                    scope={scope}
                    tick={tick}
                    onAuthLost={onAuthLost}
                    headerAction={
                      <div className="preview-trigger-group">

                        <button
                          ref={previewButtonRef}
                          type="button"
                          className={`secondary preview-toggle ${
                            showingPreview ? "active" : ""
                          }`}
                          disabled={!previewAvailable}
                          aria-expanded={showingPreview}
                          aria-controls={
                            showingPreview
                              ? "demo-preview"
                              : undefined
                          }
                          title={
                            previewAvailable
                              ? "Toggle live demo preview"
                              : "Available in Default → Production"
                          }
                          onClick={() => {
                            if (showingPreview) {
                              closePreview();
                            } else {
                              setPreviewOpen(true);
                            }
                          }}
                        >
                          <Icon name="panel" size={18} />

                          {showingPreview
                            ? "Hide Preview"
                            : "Live Preview"}

                        </button>

                        {!previewAvailable && (
                          <span className="preview-unavailable">
                            Available in Default · Production
                          </span>
                        )}

                      </div>
                    }
                  />

                </div>

                {showingPreview && (
                  <DemoPreview
                    width={previewWidth}
                    onResize={setPreviewWidth}
                    onClose={closePreview}
                  />
                )}

              </div>

            )}

            {view === "keys" && (
              <KeysView
                key={scope}
                scope={scope}
                onAuthLost={onAuthLost}
              />
            )}

            {view === "audit" && (
              <AuditView
                key={scope}
                scope={scope}
                tick={tick}
                onAuthLost={onAuthLost}
              />
            )}

          </>
        )}

      </main>
    </>
  );
}
