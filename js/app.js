import { supabase } from "./supabaseClient.js";
import { api } from "./api.js";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const state = {
  session: null,
  profile: null,
  categories: [],
  selectedCategory: "all",
  searchQuery: "",
  currentStoryId: null,
  feedTab: "explore",
  replyToResponse: null,
  creatorStatusFilter: "all",
  creatorStoriesMetrics: [],
  authMode: "login",
};

function showToast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add("hidden"), 3200);
}

function setStatus(selector, msg) {
  const el = $(selector);
  if (el) el.textContent = msg;
}

function formatDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("es-AR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function sanitizeHTML(html) {
  const doc = new DOMParser().parseFromString(html || "", "text/html");
  doc.querySelectorAll("script, style, iframe, object, embed").forEach((n) => n.remove());
  doc.querySelectorAll("*").forEach((el) => {
    [...el.attributes].forEach((attr) => {
      if (attr.name.startsWith("on")) el.removeAttribute(attr.name);
    });
  });
  return doc.body.innerHTML;
}

function updateCoverPreview(url = "") {
  const cleanUrl = (url || "").trim();
  const wrap = $("#storyImagePreviewWrap");
  const img = $("#storyImagePreview");

  if (!cleanUrl) {
    img.src = "";
    wrap.classList.add("hidden");
    return;
  }

  img.src = cleanUrl;
  wrap.classList.remove("hidden");
}

function clearReplyTarget() {
  state.replyToResponse = null;
  $("#replyTargetBanner")?.classList.add("hidden");
  if ($("#replyTargetAuthor")) $("#replyTargetAuthor").textContent = "";
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (/[",;\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function exportCreatorMetricsToCsv() {
  const rows =
    state.creatorStatusFilter === "all"
      ? state.creatorStoriesMetrics
      : state.creatorStoriesMetrics.filter((s) => s.statusKey === state.creatorStatusFilter);

  if (!rows.length) {
    return showToast("No hay historias visibles para exportar.");
  }

  const headers = [
    "ID Historia",
    "Titulo",
    "Estado",
    "Vistas Totales",
    "Me Gusta Totales",
    "Fecha Creacion",
  ];

  const csvLines = [
    headers.join(","),
    ...rows.map((s) =>
      [
        escapeCsvCell(s.historia_id),
        escapeCsvCell(s.titulo),
        escapeCsvCell(s.statusLabel),
        Number(s.total_vistas || 0),
        Number(s.total_me_gusta || 0),
        escapeCsvCell(s.created_at ? new Date(s.created_at).toLocaleDateString("es-AR") : ""),
      ].join(",")
    ),
  ];

  const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const dateTag = new Date().toISOString().slice(0, 10);
  const filterTag = state.creatorStatusFilter === "all" ? "todas" : state.creatorStatusFilter;

  a.href = url;
  a.download = `escuchame-metricas-${filterTag}-${dateTag}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  showToast(`CSV exportado (${rows.length} historias).`);
}

function syncAuthUI() {
  const loggedIn = Boolean(state.session);
  const isAdmin = Boolean(state.profile?.admin);

  $$(".auth-only").forEach((el) => el.classList.toggle("hidden", !loggedIn));
  $$(".guest-only").forEach((el) => el.classList.toggle("hidden", loggedIn));
  $$(".admin-only").forEach((el) => el.classList.toggle("hidden", !isAdmin));
}

function navigate(viewName, param = null) {
  $$(".view").forEach((v) => v.classList.add("hidden"));
  $(`#view-${viewName}`)?.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });

  if (viewName === "home") return renderHome();
  if (viewName === "reader" && param) return renderStoryReader(param);
  if (viewName === "author" && param) return renderAuthorPage(param);
  if (viewName === "category" && param) return renderCategoryPage(param);
  if (viewName === "admin") return renderAdminPanel();
  if (viewName === "settings") return renderSettings();
}

function renderCategoriesBar() {
  const bar = $("#categoriesBar");
  const catSelect = $("#storyCategory");

  bar.innerHTML = [
    `<button type="button" class="chip ${state.selectedCategory === "all" ? "active" : ""}" data-cat="all">Todas</button>`,
    ...state.categories.map(
      (c) =>
        `<button type="button" class="chip ${state.selectedCategory === c.id ? "active" : ""}" data-cat="${c.id}">${c.nombre}</button>`
    ),
  ].join("");

  if (catSelect) {
    catSelect.innerHTML = [
      `<option value="">Sin categoría</option>`,
      ...state.categories.map((c) => `<option value="${c.id}">${c.nombre}</option>`),
    ].join("");
  }
}

function renderStoryCard(story) {
  const hasCover = Boolean(story.imagen_generada);
  const authorName = story.author?.nombre || "Autor";
  const catBadge = story.categorias
    ? `<button type="button" class="btn-link small" style="padding:0" data-open-category="${story.categorias.id}">${story.categorias.nombre}</button>`
    : "";

  return `
    <article class="story-card ${hasCover ? "" : "no-cover"}">
      <div>
        <div class="meta">
          <button type="button" class="btn-link" style="padding:0;font-weight:500" data-open-author="${story.creador_id}">${authorName}</button>
          <span>·</span>
          <span>${formatDate(story.created_at)}</span>
          ${catBadge ? `<span>·</span>${catBadge}` : ""}
        </div>
        <h2 data-open-story="${story.id}">${story.titulo}</h2>
        ${story.subtitulo ? `<p>${story.subtitulo}</p>` : ""}
        <div class="meta">
          <button type="button" class="btn-link small" style="padding:0" data-open-story="${story.id}">Leer historia</button>
          ${
            state.session && state.session.user.id !== story.creador_id
              ? `<span>·</span>
                 <button type="button" class="btn-link small" style="padding:0" data-mute-story="${story.id}">Silenciar historia</button>
                 <span>·</span>
                 <button type="button" class="btn-link small" style="padding:0" data-mute-author="${story.creador_id}">Silenciar autor</button>`
              : ""
          }
        </div>
      </div>
      ${
        hasCover
          ? `<img src="${story.imagen_generada}" alt="${story.titulo}" class="story-cover" data-open-story="${story.id}" />`
          : ""
      }
    </article>
  `;
}

// --- VISTA 1: HOME FEED ---
async function renderHome() {
  setStatus("#feedStatus", "Cargando historias...");
  $("#storiesFeed").innerHTML = "";

  try {
    const stories =
      state.feedTab === "saved"
        ? await api.getSavedStories({
            userId: state.session?.user?.id || null,
            categoryId: state.selectedCategory,
            query: state.searchQuery,
          })
        : await api.getFeedStories({
            categoryId: state.selectedCategory,
            query: state.searchQuery,
            userId: state.session?.user?.id || null,
            feedTab: state.feedTab,
          });

    if (!stories.length) {
      const emptyMsg =
        state.feedTab === "saved"
          ? "Aún no tienes historias guardadas en tu lista."
          : state.feedTab === "following"
          ? "Aún no hay historias de los autores o categorías que sigues."
          : "No se encontraron historias con los filtros actuales.";
      setStatus("#feedStatus", emptyMsg);
      return;
    }

    setStatus("#feedStatus", "");
    $("#storiesFeed").innerHTML = stories.map(renderStoryCard).join("");
  } catch (err) {
    setStatus("#feedStatus", `Error al cargar historias: ${err.message}`);
  }
}

// --- VISTA 2: LECTOR DE HISTORIA ---
async function renderStoryReader(storyId) {
  state.currentStoryId = storyId;
  state.replyToResponse = null;
  clearReplyTarget();

  try {
    const userId = state.session?.user?.id || null;
    await api.registerView(storyId, userId);
    const { story, responses, likes, viewsCount, responseLikes } = await api.getStoryById(storyId);

    const authorName = story.author?.nombre || "Autor";
    const isLiked = Boolean(userId && likes.some((l) => l.creador_id === userId));

    $("#readerArticle").innerHTML = `
      <div class="reader-header">
        ${
          story.categorias
            ? `<button type="button" class="chip" data-open-category="${story.categorias.id}">${story.categorias.nombre}</button>`
            : ""
        }
        <h1>${story.titulo}</h1>
        ${story.subtitulo ? `<p class="reader-subtitle">${story.subtitulo}</p>` : ""}
      </div>

      <div class="reader-author-bar">
        <div>
          <button type="button" class="btn-link" style="padding:0;font-weight:600;font-size:1rem" data-open-author="${story.creador_id}">
            ${authorName}
          </button>
          <div class="muted small">Publicado el ${formatDate(story.created_at)}</div>
        </div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap">
          ${
            userId && userId !== story.creador_id
              ? `<button type="button" class="btn-outline" data-follow-author="${story.creador_id}">Seguir / Dejar de seguir</button>
                 <button type="button" class="btn-danger" data-report-story="${story.id}">Reportar</button>`
              : ""
          }
        </div>
      </div>

      ${story.imagen_generada ? `<img src="${story.imagen_generada}" alt="${story.titulo}" class="reader-cover" />` : ""}

      <div class="reader-body">${story.contenido}</div>

      ${story.nota ? `<aside class="reader-note"><strong>Nota del autor:</strong> ${story.nota}</aside>` : ""}
    `;

    $("#likesCount").textContent = likes.length;
    $("#viewsCount").textContent = viewsCount;
    $("#btnLikeStory").classList.toggle("btn-primary", isLiked);
    $("#btnLikeStory").classList.toggle("btn-outline", !isLiked);

    const saveBtn = $("#btnSaveStory");
    if (saveBtn) {
      const savedList = Array.isArray(state.profile?.save_list) ? state.profile.save_list : [];
      const isSaved = Boolean(userId && savedList.includes(storyId));
      saveBtn.classList.toggle("hidden", !userId);
      saveBtn.classList.toggle("btn-primary", isSaved);
      saveBtn.classList.toggle("btn-outline", !isSaved);
      saveBtn.textContent = isSaved ? "Guardada ✓" : "Guardar historia";
    }

    $("#responsesCount").textContent = responses.length;
    $("#responsesList").innerHTML = responses.length
      ? responses
          .map((r) => {
            const rLikes = responseLikes.filter((rl) => rl.respuesta_id === r.id);
            const rLikedByMe = Boolean(
              userId && rLikes.some((rl) => rl.creador_id === userId)
            );
            const respAuthorName = r.author?.nombre || "Lector";

            const quoteMatch = (r.contenido || "").match(/^\[CITA:\s*(.+?)\s*\|\s*(.+?)\]\n([\s\S]*)$/);
            const isReply = Boolean(quoteMatch);
            const quotedAuthor = quoteMatch ? quoteMatch[1] : "";
            const quotedExcerpt = quoteMatch ? quoteMatch[2] : "";
            const cleanBody = quoteMatch ? quoteMatch[3] : r.contenido;

            return `
            <article class="response-item ${isReply ? "is-reply" : ""}">
              <div class="meta">
                <button type="button" class="btn-link" style="padding:0;font-weight:500" data-open-author="${r.creador_id}">
                  ${respAuthorName}
                </button>
                · ${formatDate(r.created_at)}
              </div>
              ${
                isReply
                  ? `<div class="quote-snippet">En respuesta a <strong>${quotedAuthor}</strong>: “${quotedExcerpt}”</div>`
                  : ""
              }
              <p style="margin:0.35rem 0 0.65rem">${cleanBody}</p>
              <div style="display:flex;gap:1rem;align-items:center">
                <button
                  type="button"
                  class="btn-link ${rLikedByMe ? "active-like" : ""}"
                  style="padding:0;font-size:0.85rem"
                  data-like-response="${r.id}"
                >
                  ${rLikedByMe ? "♥" : "♡"} Me gusta (${rLikes.length})
                </button>
                <button
                  type="button"
                  class="btn-link"
                  style="padding:0;font-size:0.85rem"
                  data-reply-response="${r.id}"
                  data-reply-author="${respAuthorName.replace(/"/g, "&quot;")}"
                  data-reply-excerpt="${cleanBody.slice(0, 90).replace(/"/g, "&quot;")}"
                >
                  Responder
                </button>
              </div>
            </article>`;
          })
          .join("")
      : `<p class="muted small">Aún no hay respuestas. Sé el primero en comentar.</p>`;
  } catch (err) {
    showToast(`No se pudo abrir la historia: ${err.message}`);
    navigate("home");
  }
}

// --- VISTA 3A: PÁGINA DE AUTOR ---
async function renderAuthorPage(authorId) {
  try {
    const userId = state.session?.user?.id || null;
    const { author, stories, followersCount, isFollowing } = await api.getAuthorPageData(authorId, userId);
    const isSelf = userId === authorId;

    const socials = [
      author.facebook ? `<a href="${author.facebook}" target="_blank" rel="noopener">Facebook</a>` : "",
      author.gorjeo ? `<a href="${author.gorjeo}" target="_blank" rel="noopener">X</a>` : "",
      author.linkedin ? `<a href="${author.linkedin}" target="_blank" rel="noopener">LinkedIn</a>` : "",
      author.instagram ? `<a href="${author.instagram}" target="_blank" rel="noopener">Instagram</a>` : "",
    ]
      .filter(Boolean)
      .join(" · ");

    $("#authorHeader").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap">
        <div style="display:flex;gap:1rem;align-items:center">
          ${author.foto_perfil ? `<img src="${author.foto_perfil}" alt="${author.nombre}" class="avatar-lg" />` : ""}
          <div>
            <h2 style="margin:0">${author.nombre || "Autor"}</h2>
            <p class="muted small" style="margin:0.25rem 0">${followersCount} seguidores · ${stories.length} historias</p>
            ${socials ? `<div class="small">${socials}</div>` : ""}
          </div>
        </div>
        ${
          !isSelf
            ? `<div style="display:flex;gap:0.5rem;flex-wrap:wrap">
                <button type="button" class="${isFollowing ? "btn-outline" : "btn-primary"}" id="btnToggleFollowAuthorPage" data-author="${authorId}">
                  ${isFollowing ? "Siguiendo ✓" : "Seguir autor"}
                </button>
                <button type="button" class="btn-danger" id="btnOpenReportUser" data-author="${authorId}">
                  Reportar usuario
                </button>
              </div>`
            : ""
        }
      </div>
      ${author.biografia ? `<p style="margin:1rem 0 0">${author.biografia}</p>` : ""}
    `;

    $("#authorStoriesList").innerHTML = stories.length
      ? stories.map(renderStoryCard).join("")
      : `<p class="muted">Este autor aún no tiene historias publicadas.</p>`;
  } catch (err) {
    showToast(`Error al cargar autor: ${err.message}`);
  }
}

// --- VISTA 3B: PÁGINA DE CATEGORÍA ---
async function renderCategoryPage(categoryId) {
  try {
    const userId = state.session?.user?.id || null;
    const { category, stories, followersCount, isFollowing } = await api.getCategoryPageData(categoryId, userId);

    $("#categoryHeader").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap">
        <div>
          <h2 style="margin:0">${category.nombre}</h2>
          <p class="muted small" style="margin:0.25rem 0">${followersCount} seguidores en esta categoría</p>
        </div>
        <button type="button" class="${isFollowing ? "btn-outline" : "btn-primary"}" id="btnToggleFollowCategoryPage" data-cat-follow="${categoryId}">
          ${isFollowing ? "Siguiendo categoría ✓" : "Seguir categoría"}
        </button>
      </div>
      ${category.biografia ? `<p style="margin:1rem 0 0">${category.biografia}</p>` : ""}
    `;

    $("#categoryStoriesList").innerHTML = stories.length
      ? stories.map(renderStoryCard).join("")
      : `<p class="muted">No hay historias publicadas en esta categoría.</p>`;
  } catch (err) {
    showToast(`Error al cargar categoría: ${err.message}`);
  }
}

// --- VISTA 4: PANEL CREADOR Y MODERACIÓN ADMIN ---
async function renderAdminPanel() {
  if (!state.session) return navigate("home");
  setStatus("#adminStatus", "Cargando métricas y panel...");

  try {
    const userId = state.session.user.id;
    const { storiesMetrics, summary } = await api.getCreatorDashboardData(userId);

    const totalViews = Number(summary.visitas_totales || 0);
    const totalLikes = Number(summary.me_gusta_totales || 0);
    const avgCreator = Number(summary.promedio_vistas_por_historia || 0);
    const avgOthers = Number(summary.promedio_vistas_otros_escritores || 0);
    const diff = Number(summary.diferencia_vs_otros || 0);
    const pct = summary.variacion_porcentual_vs_otros;

    $("#metricTotalViews").textContent = totalViews.toLocaleString("es-AR");
    $("#metricTotalLikes").textContent = totalLikes.toLocaleString("es-AR");
    $("#metricAvgCreator").textContent = `${avgCreator} vis.`;

    const benchmarkEl = $("#metricBenchmark");
    const detailEl = $("#metricBenchmarkDetail");

    if (pct === null || avgOthers === 0) {
      benchmarkEl.textContent = avgCreator > 0 ? `${avgCreator} vis./hist.` : "Sin datos previos";
      benchmarkEl.style.color = "var(--text)";
      detailEl.textContent = "Aún no hay suficientes historias de otros escritores para comparar.";
    } else {
      const pctNum = Number(pct);
      const signPct = pctNum > 0 ? "+" : "";
      const signDiff = diff > 0 ? "+" : "";

      benchmarkEl.textContent = `${signPct}${pctNum}%`;
      benchmarkEl.style.color =
        pctNum > 0 ? "var(--accent)" : pctNum < 0 ? "var(--danger)" : "var(--text)";

      detailEl.textContent = `${signDiff}${diff} vis. vs. promedio de otros escritores (${avgOthers} vis./hist.)`;
    }

    const enrichedStories = storiesMetrics.map((s) => {
      const isHidden = s.estado === "oculta";
      const isPublished = !isHidden && Boolean(s.publicated);
      const statusKey = isHidden ? "ocultas" : isPublished ? "publicadas" : "borradores";
      const statusLabel = isHidden
        ? "Oculta (Moderación)"
        : isPublished
        ? "Publicada"
        : "Borrador";
      return { ...s, statusKey, statusLabel };
    });

    state.creatorStoriesMetrics = enrichedStories;

    const filteredStories =
      state.creatorStatusFilter === "all"
        ? enrichedStories
        : enrichedStories.filter((s) => s.statusKey === state.creatorStatusFilter);

    $("#creatorStoriesTable").innerHTML = filteredStories.length
      ? filteredStories
          .map(
            (s) => `
            <tr>
              <td>
                <button type="button" class="btn-link" style="padding:0;text-align:left;font-weight:500" data-open-story="${s.historia_id}">
                  ${s.titulo}
                </button>
              </td>
              <td>${s.statusLabel}</td>
              <td>${Number(s.total_vistas || 0).toLocaleString("es-AR")}</td>
              <td>${Number(s.total_me_gusta || 0).toLocaleString("es-AR")}</td>
              <td>
                <button type="button" class="btn-outline" data-edit-story="${s.historia_id}">Editar</button>
                <button type="button" class="btn-danger" data-delete-story="${s.historia_id}">Eliminar</button>
              </td>
            </tr>`
          )
          .join("")
      : `<tr><td colspan="5" class="muted">No hay historias que coincidan con el filtro seleccionado.</td></tr>`;

    if (state.profile?.admin) {
      const [reports, userReports, categoriesList] = await Promise.all([
        api.getReports(),
        api.getUserReports(),
        api.getCategories(),
      ]);

      state.categories = categoriesList;

      $("#reportsTableBody").innerHTML = reports.length
        ? reports
            .map(
              (r) => `
            <tr>
              <td>${r.historias?.titulo || "Historia eliminada"}</td>
              <td>${r.tipo}</td>
              <td>${r.revisado ? "Revisado ✓" : "Pendiente"}</td>
              <td>
                ${!r.revisado ? `<button type="button" class="btn-outline" data-review-report="${r.id}">Marcar revisado</button>` : ""}
                <button type="button" class="btn-danger" data-hide-story="${r.historia_id}" data-report-id="${r.id}">Ocultar historia</button>
              </td>
            </tr>`
            )
            .join("")
        : `<tr><td colspan="4" class="muted">No hay reportes pendientes de revisión.</td></tr>`;

      const reportedIds = userReports.map((ur) => ur.usuario_reportado_id);
      const profilesMap = await api.getPublicProfilesByIds(reportedIds);

      $("#userReportsTableBody").innerHTML = userReports.length
        ? userReports
            .map((ur) => {
              const reportedUser = profilesMap[ur.usuario_reportado_id];
              const userLabel =
                reportedUser?.nombre || `Usuario ${ur.usuario_reportado_id.slice(0, 8)}...`;
              return `
              <tr>
                <td>
                  <button type="button" class="btn-link" style="padding:0;font-weight:500" data-open-author="${ur.usuario_reportado_id}">
                    ${userLabel}
                  </button>
                </td>
                <td>${ur.motivo || "Sin detalle"}</td>
                <td>${ur.revisado ? "Revisado ✓" : "Pendiente"}</td>
                <td>
                  ${
                    !ur.revisado
                      ? `<button type="button" class="btn-outline" data-review-user-report="${ur.id}">Marcar revisado</button>`
                      : `<span class="muted small">Atendido</span>`
                  }
                </td>
              </tr>`;
            })
            .join("")
        : `<tr><td colspan="4" class="muted">No hay reportes de usuarios registrados.</td></tr>`;

      $("#adminCategoriesTableBody").innerHTML = categoriesList.length
        ? categoriesList
            .map(
              (c) => `
            <tr>
              <td>
                <button type="button" class="btn-link" style="padding:0;font-weight:500" data-open-category="${c.id}">
                  ${c.nombre}
                </button>
              </td>
              <td class="muted small">${c.biografia || "Sin descripción"}</td>
              <td>
                <button type="button" class="btn-outline" data-edit-category="${c.id}">Editar</button>
                <button type="button" class="btn-danger" data-delete-category="${c.id}">Eliminar</button>
              </td>
            </tr>`
            )
            .join("")
        : `<tr><td colspan="3" class="muted">No hay categorías creadas.</td></tr>`;
    }

    setStatus("#adminStatus", "");
  } catch (err) {
    setStatus("#adminStatus", `Error en el panel: ${err.message}`);
  }
}

// --- VISTA 5: CONFIGURACIÓN ---
async function renderSettings() {
  if (!state.session) return navigate("home");
  const userId = state.session.user.id;
  const p = await api.getMyProfile(userId);
  state.profile = p;

  $("#setNombre").value = p?.nombre || "";
  $("#setBiografia").value = p?.biografia || "";
  $("#setFoto").value = p?.foto_perfil || "";
  $("#setFacebook").value = p?.facebook || "";
  $("#setGorjeo").value = p?.gorjeo || "";
  $("#setLinkedin").value = p?.linkedin || "";
  $("#setInstagram").value = p?.instagram || "";

  const [following, mutedData] = await Promise.all([
    api.getFollowingAuthors(userId),
    api.getMutedItems(userId),
  ]);

  $("#followingList").innerHTML = following.length
    ? following
        .map(
          (f) => `
        <li>
          <button type="button" class="btn-link" style="padding:0;font-weight:500" data-open-author="${f.usuario_seguido_id}">
            ${f.author?.nombre || "Autor"}
          </button>
          <button type="button" class="btn-outline" data-unfollow-author="${f.usuario_seguido_id}">Dejar de seguir</button>
        </li>`
        )
        .join("")
    : `<li class="muted small">Aún no sigues a ningún autor.</li>`;

  const { mutedAuthors, mutedStories } = mutedData;

  $("#mutedAuthorsList").innerHTML = mutedAuthors.length
    ? mutedAuthors
        .map(
          (ma) => `
        <li>
          <span>
            <button type="button" class="btn-link" style="padding:0;font-weight:500" data-open-author="${ma.autor_silenciado_id}">
              ${ma.autorNombre}
            </button>
            <span class="muted small"> · ${formatDate(ma.created_at)}</span>
          </span>
          <button type="button" class="btn-outline" data-unmute-author="${ma.id}">
            Dejar de silenciar
          </button>
        </li>`
        )
        .join("")
    : `<li class="muted small">No tienes autores silenciados.</li>`;

  $("#mutedStoriesList").innerHTML = mutedStories.length
    ? mutedStories
        .map(
          (ms) => `
        <li>
          <span>
            <button type="button" class="btn-link" style="padding:0;font-weight:500" data-open-story="${ms.historia_id}">
              ${ms.historiaTitulo}
            </button>
            <span class="muted small"> · ${formatDate(ms.created_at)}</span>
          </span>
          <button type="button" class="btn-outline" data-unmute-story="${ms.id}">
            Restaurar en feed
          </button>
        </li>`
        )
        .join("")
    : `<li class="muted small">No tienes publicaciones silenciadas.</li>`;
}

// --- EVENTOS ---
function bindEvents() {
  document.addEventListener("click", async (e) => {
    try {
      const navTarget = e.target.closest("[data-nav]")?.dataset.nav;
      if (navTarget) {
        e.preventDefault();
        return navigate(navTarget);
      }

      const tabBtn = e.target.closest("[data-feed-tab]");
      if (tabBtn) {
        const nextTab = tabBtn.dataset.feedTab;
        if ((nextTab === "following" || nextTab === "saved") && !state.session) {
          return showToast("Inicia sesión para acceder a esta pestaña.");
        }
        state.feedTab = nextTab;
        $$("[data-feed-tab]").forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.feedTab === nextTab);
        });
        return renderHome();
      }

      const catChip = e.target.closest("[data-cat]");
      if (catChip) {
        state.selectedCategory = catChip.dataset.cat;
        renderCategoriesBar();
        return renderHome();
      }

      const storyId = e.target.closest("[data-open-story]")?.dataset.openStory;
      if (storyId) return navigate("reader", storyId);

      const authorId = e.target.closest("[data-open-author]")?.dataset.openAuthor;
      if (authorId) return navigate("author", authorId);

      const catPageId = e.target.closest("[data-open-category]")?.dataset.openCategory;
      if (catPageId) return navigate("category", catPageId);

      // Lector: Me gusta historia
      if (e.target.id === "btnLikeStory") {
        if (!state.session) return showToast("Inicia sesión para dar Me gusta.");
        await api.toggleStoryLike(state.currentStoryId, state.session.user.id);
        return renderStoryReader(state.currentStoryId);
      }

      // Lector: Guardar historia en save_list
      if (e.target.id === "btnSaveStory") {
        if (!state.session) return showToast("Inicia sesión para guardar historias.");
        const { saved, saveList } = await api.toggleSavedStory(
          state.session.user.id,
          state.currentStoryId
        );
        if (state.profile) state.profile.save_list = saveList;
        showToast(saved ? "Historia guardada en tu lista." : "Historia quitada de guardados.");
        return renderStoryReader(state.currentStoryId);
      }

      // Respuestas: Me gusta
      const likeResponseId = e.target.closest("[data-like-response]")?.dataset.likeResponse;
      if (likeResponseId) {
        if (!state.session) return showToast("Inicia sesión para dar 'Me gusta' a una respuesta.");
        await api.toggleResponseLike(likeResponseId, state.session.user.id);
        return renderStoryReader(state.currentStoryId);
      }

      // Respuestas: Citar respuesta específica
      const replyBtn = e.target.closest("[data-reply-response]");
      if (replyBtn) {
        if (!state.session) return showToast("Inicia sesión para responder a un comentario.");
        const author = replyBtn.dataset.replyAuthor || "Lector";
        const excerpt = (replyBtn.dataset.replyExcerpt || "").replace(/\s+/g, " ").trim();
        state.replyToResponse = {
          id: replyBtn.dataset.replyResponse,
          author,
          excerpt,
        };
        $("#replyTargetAuthor").textContent = author;
        $("#replyTargetBanner").classList.remove("hidden");
        $("#responseInput").focus();
      }

      if (e.target.id === "btnCancelReplyTarget") {
        clearReplyTarget();
      }

      // Seguir autor
      const followAuthorId =
        e.target.closest("[data-follow-author]")?.dataset.followAuthor ||
        e.target.closest("#btnToggleFollowAuthorPage")?.dataset.author;
      if (followAuthorId) {
        if (!state.session) return showToast("Inicia sesión para seguir autores.");
        const nowFollowing = await api.toggleFollowAuthor(state.session.user.id, followAuthorId);
        showToast(nowFollowing ? "Ahora sigues a este autor." : "Dejaste de seguir a este autor.");
        if (!$("#view-author").classList.contains("hidden")) return renderAuthorPage(followAuthorId);
      }

      // Seguir categoría (seguidores_de_gatos)
      const catFollowId = e.target.closest("[data-cat-follow]")?.dataset.catFollow;
      if (catFollowId) {
        if (!state.session) return showToast("Inicia sesión para seguir categorías.");
        const nowFollowing = await api.toggleFollowCategory(state.session.user.id, catFollowId);
        showToast(nowFollowing ? "Siguiendo categoría." : "Dejaste de seguir la categoría.");
        return renderCategoryPage(catFollowId);
      }

      // Silenciar autor / historia
      const muteAuthorId = e.target.closest("[data-mute-author]")?.dataset.muteAuthor;
      if (muteAuthorId && state.session) {
        await api.muteAuthor(state.session.user.id, muteAuthorId);
        showToast("Autor silenciado de tu feed.");
        return renderHome();
      }

      const muteStoryId = e.target.closest("[data-mute-story]")?.dataset.muteStory;
      if (muteStoryId && state.session) {
        await api.muteStory(state.session.user.id, muteStoryId);
        showToast("Historia silenciada de tu feed.");
        return renderHome();
      }

      // Reportar historia
      const reportStoryId = e.target.closest("[data-report-story]")?.dataset.reportStory;
      if (reportStoryId) {
        if (!state.session) return showToast("Inicia sesión para reportar.");
        const motivo = prompt("Motivo del reporte:", "Contenido inapropiado");
        if (!motivo) return;
        await api.reportStory(state.session.user.id, reportStoryId, motivo);
        showToast("Reporte enviado a moderación.");
      }

      // Modal reportar usuario
      if (e.target.id === "btnOpenReportUser") {
        if (!state.session) return showToast("Inicia sesión para reportar un usuario.");
        const targetId = e.target.dataset.author;
        $("#reportUserForm").reset();
        $("#reportTargetUserId").value = targetId;
        $("#reportUserModal").showModal();
      }

      if (e.target.id === "btnCloseReportUser") {
        $("#reportUserModal").close();
      }

      // Editor enriquecido toolbar
      const cmdBtn = e.target.closest("[data-cmd]");
      if (cmdBtn) {
        document.execCommand(cmdBtn.dataset.cmd, false, cmdBtn.dataset.val || null);
        $("#storyRichEditor").focus();
      }

      if (e.target.id === "btnClearCoverImage") {
        $("#storyImageFile").value = "";
        $("#storyImage").value = "";
        updateCoverPreview("");
      }

      if (e.target.id === "btnResetEditor") {
        $("#storyEditorForm").reset();
        $("#storyRichEditor").innerHTML = "";
        $("#editStoryId").value = "";
        $("#editorHeading").textContent = "Nueva Historia";
        updateCoverPreview("");
      }

      // Panel Creador: filtro por estado
      const statusFilterBtn = e.target.closest("[data-creator-status]");
      if (statusFilterBtn) {
        const nextStatus = statusFilterBtn.dataset.creatorStatus;
        state.creatorStatusFilter = nextStatus;
        $$("[data-creator-status]").forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.creatorStatus === nextStatus);
        });
        return renderAdminPanel();
      }

      // Panel Creador: exportar CSV
      if (e.target.id === "btnExportMetricsCsv") {
        exportCreatorMetricsToCsv();
      }

      // Panel Creador: editar historia
      const editStoryId = e.target.closest("[data-edit-story]")?.dataset.editStory;
      if (editStoryId) {
        const { story } = await api.getStoryById(editStoryId);
        $("#editStoryId").value = story.id;
        $("#storyTitle").value = story.titulo || "";
        $("#storySubtitle").value = story.subtitulo || "";
        $("#storyCategory").value = story.categoria_id || "";
        $("#storyImageFile").value = "";
        $("#storyImage").value = story.imagen_generada || "";
        updateCoverPreview(story.imagen_generada || "");
        $("#storyRichEditor").innerHTML = story.contenido || "";
        $("#storyNote").value = story.nota || "";
        $("#storyPublicated").checked = Boolean(story.publicated);
        $("#editorHeading").textContent = "Editando Historia";
        $("#storyTitle").focus();
      }

      // Panel Creador: eliminar historia
      const delStoryId = e.target.closest("[data-delete-story]")?.dataset.deleteStory;
      if (delStoryId) {
        if (!confirm("¿Eliminar esta historia?")) return;
        await api.softDeleteStory(delStoryId);
        showToast("Historia eliminada.");
        return renderAdminPanel();
      }

      // Admin: moderación de reportaje
      const revReportId = e.target.closest("[data-review-report]")?.dataset.reviewReport;
      if (revReportId) {
        await api.markReportReviewed(revReportId);
        showToast("Reporte marcado como revisado.");
        return renderAdminPanel();
      }

      const hideBtn = e.target.closest("[data-hide-story]");
      if (hideBtn) {
        await api.hideStoryByModeration(hideBtn.dataset.hideStory, hideBtn.dataset.reportId);
        showToast("Historia ocultada por moderación.");
        return renderAdminPanel();
      }

      // Admin: moderación de informar_al_usuario
      const reviewUserReportId = e.target.closest("[data-review-user-report]")?.dataset.reviewUserReport;
      if (reviewUserReportId) {
        await api.markUserReportReviewed(reviewUserReportId);
        showToast("Informe de usuario marcado como revisado.");
        return renderAdminPanel();
      }

      // Admin: gestión de categorías
      const editCatId = e.target.closest("[data-edit-category]")?.dataset.editCategory;
      if (editCatId) {
        const cat = state.categories.find((c) => c.id === editCatId);
        if (!cat) return;
        $("#editCategoryId").value = cat.id;
        $("#catNombre").value = cat.nombre || "";
        $("#catBiografia").value = cat.biografia || "";
        $("#catImagen").value = cat.imagen || "";
        $("#catImagenFondo").value = cat.imagen_fondo || "";
        $("#categoryFormHeading").textContent = "Editando Categoría";
        $("#catNombre").focus();
      }

      if (e.target.id === "btnResetCategoryForm") {
        $("#categoryAdminForm").reset();
        $("#editCategoryId").value = "";
        $("#categoryFormHeading").textContent = "Nueva Categoría";
      }

      const delCatId = e.target.closest("[data-delete-category]")?.dataset.deleteCategory;
      if (delCatId) {
        if (!confirm("¿Eliminar esta categoría?")) return;
        await api.softDeleteCategory(delCatId);
        state.categories = await api.getCategories();
        renderCategoriesBar();
        showToast("Categoría eliminada.");
        return renderAdminPanel();
      }

      // Configuración: dejar de seguir o des-silenciar
      const unfollowAuthorId = e.target.closest("[data-unfollow-author]")?.dataset.unfollowAuthor;
      if (unfollowAuthorId && state.session) {
        await api.toggleFollowAuthor(state.session.user.id, unfollowAuthorId);
        showToast("Dejaste de seguir al autor.");
        return renderSettings();
      }

      const unmuteAuthorId = e.target.closest("[data-unmute-author]")?.dataset.unmuteAuthor;
      if (unmuteAuthorId && state.session) {
        await api.unmuteAuthor(unmuteAuthorId, state.session.user.id);
        showToast("Autor restaurado en tu feed.");
        return renderSettings();
      }

      const unmuteStoryId = e.target.closest("[data-unmute-story]")?.dataset.unmuteStory;
      if (unmuteStoryId && state.session) {
        await api.unmuteStory(unmuteStoryId, state.session.user.id);
        showToast("Publicación restaurada en tu feed.");
        return renderSettings();
      }

      // Modal Auth
      if (e.target.id === "btnOpenAuth") {
        state.authMode = "login";
        $("#authTitle").textContent = "Iniciar sesión en Escúchame";
        $("#authNameWrap").classList.add("hidden");
        $("#btnToggleAuthMode").textContent = "¿No tienes cuenta? Regístrate";
        $("#authModal").showModal();
      }

      if (e.target.id === "btnCloseAuth") {
        $("#authModal").close();
      }

      if (e.target.id === "btnToggleAuthMode") {
        state.authMode = state.authMode === "login" ? "signup" : "login";
        const isSignup = state.authMode === "signup";
        $("#authTitle").textContent = isSignup ? "Crear cuenta en Escúchame" : "Iniciar sesión en Escúchame";
        $("#authNameWrap").classList.toggle("hidden", !isSignup);
        $("#btnToggleAuthMode").textContent = isSignup
          ? "¿Ya tienes cuenta? Inicia sesión"
          : "¿No tienes cuenta? Regístrate";
      }

      if (e.target.id === "btnLogout") {
        await api.signOut();
        state.session = null;
        state.profile = null;
        state.feedTab = "explore";
        $$("[data-feed-tab]").forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.feedTab === "explore");
        });
        syncAuthUI();
        showToast("Sesión cerrada.");
        navigate("home");
      }
    } catch (err) {
      showToast(err.message);
    }
  });

  // Búsqueda en tiempo real
  $("#searchInput").addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    if (!$("#view-home").classList.contains("hidden")) {
      renderHome();
    }
  });

  // Vista previa de portada
  $("#storyImageFile").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    updateCoverPreview(URL.createObjectURL(file));
  });

  $("#storyImage").addEventListener("input", (e) => {
    if (!$("#storyImageFile").files?.length) {
      updateCoverPreview(e.target.value);
    }
  });

  // Autenticación
  $("#authForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const email = $("#authEmail").value.trim();
      const password = $("#authPassword").value;
      const nombre = $("#authName").value.trim();

      if (state.authMode === "signup") {
        await api.signUp(email, password, nombre || email.split("@")[0]);
        showToast("Cuenta creada. Revisa tu correo si la confirmación está activa.");
      } else {
        await api.signIn(email, password);
        showToast("¡Bienvenido a Escúchame!");
      }
      $("#authModal").close();
      $("#authForm").reset();
    } catch (err) {
      showToast(err.message);
    }
  });

  // Guardar historia
  $("#storyEditorForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    try {
      const editId = $("#editStoryId").value || null;
      const publicated = $("#storyPublicated").checked;
      const selectedFile = $("#storyImageFile").files?.[0] || null;
      let coverUrl = $("#storyImage").value.trim();

      if (selectedFile) {
        showToast("Subiendo imagen de portada...");
        coverUrl = await api.uploadStoryCover(state.session.user.id, selectedFile);
        $("#storyImage").value = coverUrl;
      }

      const payload = {
        creador_id: state.session.user.id,
        titulo: $("#storyTitle").value.trim(),
        subtitulo: $("#storySubtitle").value.trim(),
        contenido: sanitizeHTML($("#storyRichEditor").innerHTML),
        nota: $("#storyNote").value.trim(),
        imagen_generada: coverUrl,
        categoria_id: $("#storyCategory").value || null,
        publicated,
        estado: publicated ? "publicado" : "borrador",
      };

      await api.saveStory(payload, editId);
      $("#storyEditorForm").reset();
      $("#storyRichEditor").innerHTML = "";
      $("#editStoryId").value = "";
      $("#editorHeading").textContent = "Nueva Historia";
      updateCoverPreview("");
      showToast(editId ? "Historia actualizada." : "Historia guardada.");
      renderAdminPanel();
    } catch (err) {
      showToast(`Error al guardar: ${err.message}`);
    } finally {
      submitBtn.disabled = false;
    }
  });

  // Publicar respuesta
  $("#responseForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.session) return showToast("Inicia sesión para responder.");
    const rawText = $("#responseInput").value.trim();
    if (!rawText) return;

    const finalContent = state.replyToResponse
      ? `[CITA: ${state.replyToResponse.author} | ${state.replyToResponse.excerpt}]\n${rawText}`
      : rawText;

    await api.addResponse({
      historia_id: state.currentStoryId,
      creador_id: state.session.user.id,
      contenido: finalContent,
    });

    $("#responseInput").value = "";
    clearReplyTarget();
    showToast("Respuesta publicada.");
    renderStoryReader(state.currentStoryId);
  });

  // Guardar perfil
  $("#profileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api.updateMyProfile(state.session.user.id, {
        nombre: $("#setNombre").value.trim(),
        biografia: $("#setBiografia").value.trim(),
        foto_perfil: $("#setFoto").value.trim(),
        facebook: $("#setFacebook").value.trim(),
        gorjeo: $("#setGorjeo").value.trim(),
        linkedin: $("#setLinkedin").value.trim(),
        instagram: $("#setInstagram").value.trim(),
      });
      state.profile = await api.getMyProfile(state.session.user.id);
      showToast("Perfil actualizado.");
    } catch (err) {
      showToast(err.message);
    }
  });

  // Enviar reporte de usuario (informar_al_usuario)
  $("#reportUserForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    try {
      const targetUserId = $("#reportTargetUserId").value;
      const preset = $("#reportUserPreset").value;
      const detail = $("#reportUserMotivo").value.trim();
      await api.reportUser(state.session?.user?.id, targetUserId, `${preset}: ${detail}`);
      $("#reportUserModal").close();
      $("#reportUserForm").reset();
      showToast("Informe de usuario enviado al equipo de administración.");
    } catch (err) {
      showToast(`Error al reportar usuario: ${err.message}`);
    } finally {
      submitBtn.disabled = false;
    }
  });

  // Guardar categoría (Admin)
  $("#categoryAdminForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    try {
      const editId = $("#editCategoryId").value || null;
      await api.saveCategory(
        {
          nombre: $("#catNombre").value.trim(),
          biografia: $("#catBiografia").value.trim(),
          imagen: $("#catImagen").value.trim(),
          imagen_fondo: $("#catImagenFondo").value.trim(),
        },
        editId
      );
      $("#categoryAdminForm").reset();
      $("#editCategoryId").value = "";
      $("#categoryFormHeading").textContent = "Nueva Categoría";
      state.categories = await api.getCategories();
      renderCategoriesBar();
      showToast(editId ? "Categoría actualizada." : "Categoría creada.");
      renderAdminPanel();
    } catch (err) {
      showToast(`Error al guardar categoría: ${err.message}`);
    } finally {
      submitBtn.disabled = false;
    }
  });
}

// --- INICIALIZACIÓN ---
async function init() {
  bindEvents();

  try {
    state.categories = await api.getCategories();
    renderCategoriesBar();
  } catch (err) {
    console.error("Error cargando categorías:", err);
  }

  const { data } = await supabase.auth.getSession();
  state.session = data?.session || null;
  if (state.session) {
    state.profile = await api.getMyProfile(state.session.user.id);
  }
  syncAuthUI();

  supabase.auth.onAuthStateChange(async (_event, session) => {
    state.session = session;
    state.profile = session ? await api.getMyProfile(session.user.id) : null;
    syncAuthUI();
    renderHome();
  });

  renderHome();
}

init();
