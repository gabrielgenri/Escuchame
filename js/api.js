import { supabase } from "./supabaseClient.js";

export const api = {
  // --- AUTENTICACIÓN Y PERFIL ---
  async signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  },

  async signUp(email, password, nombre) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { nombre } },
    });
    if (error) throw error;
    return data;
  },

  async signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },

  async getMyProfile(userId) {
    const { data, error } = await supabase
      .from("usuarios")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  },

  async updateMyProfile(userId, updates) {
    const { error } = await supabase
      .from("usuarios")
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (error) throw error;
  },

  async getPublicProfilesByIds(ids) {
    const uniqueIds = [...new Set((ids || []).filter(Boolean))];
    if (!uniqueIds.length) return {};
    const { data, error } = await supabase
      .from("perfiles_publicos")
      .select("*")
      .in("id", uniqueIds);
    if (error) throw error;
    const map = {};
    (data || []).forEach((p) => {
      map[p.id] = p;
    });
    return map;
  },

  // --- CATEGORÍAS ---
  async getCategories() {
    const { data, error } = await supabase
      .from("categorias")
      .select("*")
      .eq("delete", false)
      .order("nombre", { ascending: true });
    if (error) throw error;
    return data || [];
  },

  async saveCategory(payload, categoryId = null) {
    if (categoryId) {
      const { error } = await supabase
        .from("categorias")
        .update(payload)
        .eq("id", categoryId);
      if (error) throw error;
      return;
    }

    const { error } = await supabase
      .from("categorias")
      .insert({ ...payload, delete: false });
    if (error) throw error;
  },

  async softDeleteCategory(categoryId) {
    const { error } = await supabase
      .from("categorias")
      .update({ delete: true })
      .eq("id", categoryId);
    if (error) throw error;
  },

  // --- FEED DE HISTORIAS ---
  async getFeedStories({ categoryId = "all", query = "", userId = null, feedTab = "explore" } = {}) {
    let mutedAuthors = [];
    let mutedStories = [];
    let followedAuthorIds = [];
    let followedCategoryIds = [];

    if (userId) {
      const [maRes, msRes, faRes, fcRes] = await Promise.all([
        supabase.from("autores_silenciados").select("autor_silenciado_id").eq("creador_id", userId),
        supabase.from("publicaciones_silenciadas").select("historia_id").eq("creador_id", userId),
        supabase.from("seguidores").select("usuario_seguido_id").eq("creador_id", userId),
        supabase.from("seguidores_de_gatos").select("categoria_id").eq("creador_id", userId),
      ]);

      mutedAuthors = (maRes.data || []).map((r) => r.autor_silenciado_id);
      mutedStories = (msRes.data || []).map((r) => r.historia_id);
      followedAuthorIds = (faRes.data || []).map((r) => r.usuario_seguido_id);
      followedCategoryIds = (fcRes.data || []).map((r) => r.categoria_id);
    }

    if (feedTab === "following" && !userId) return [];
    if (feedTab === "following" && !followedAuthorIds.length && !followedCategoryIds.length) {
      return [];
    }

    let req = supabase
      .from("historias")
      .select("*, categorias(id, nombre)")
      .eq("publicated", true)
      .eq("delete", false)
      .neq("estado", "oculta")
      .order("created_at", { ascending: false });

    if (categoryId !== "all") {
      req = req.eq("categoria_id", categoryId);
    }

    const { data, error } = await req;
    if (error) throw error;

    const term = query.trim().toLowerCase();
    const filtered = (data || []).filter((h) => {
      if (mutedAuthors.includes(h.creador_id)) return false;
      if (mutedStories.includes(h.id)) return false;

      if (feedTab === "following") {
        const matchesAuthor = followedAuthorIds.includes(h.creador_id);
        const matchesCategory = h.categoria_id && followedCategoryIds.includes(h.categoria_id);
        if (!matchesAuthor && !matchesCategory) return false;
      }

      if (!term) return true;
      const inTitle = (h.titulo || "").toLowerCase().includes(term);
      const inSub = (h.subtitulo || "").toLowerCase().includes(term);
      const inCat = (h.categorias?.nombre || "").toLowerCase().includes(term);
      return inTitle || inSub || inCat;
    });

    const profilesMap = await this.getPublicProfilesByIds(filtered.map((h) => h.creador_id));
    return filtered.map((h) => ({
      ...h,
      author: profilesMap[h.creador_id] || null,
    }));
  },

  // --- GUARDAR / QUITAR HISTORIAS EN save_list ---
  async toggleSavedStory(userId, storyId) {
    const { data: userRow, error: uErr } = await supabase
      .from("usuarios")
      .select("save_list")
      .eq("id", userId)
      .single();
    if (uErr) throw uErr;

    const currentList = Array.isArray(userRow?.save_list) ? userRow.save_list : [];
    const exists = currentList.includes(storyId);
    const nextList = exists
      ? currentList.filter((id) => id !== storyId)
      : [...currentList, storyId];

    const { error: updErr } = await supabase
      .from("usuarios")
      .update({ save_list: nextList })
      .eq("id", userId);
    if (updErr) throw updErr;

    return { saved: !exists, saveList: nextList };
  },

  async getSavedStories({ userId, categoryId = "all", query = "" } = {}) {
    if (!userId) return [];

    const { data: userRow, error: uErr } = await supabase
      .from("usuarios")
      .select("save_list")
      .eq("id", userId)
      .single();
    if (uErr) throw uErr;

    const savedIds = Array.isArray(userRow?.save_list) ? userRow.save_list : [];
    if (!savedIds.length) return [];

    let req = supabase
      .from("historias")
      .select("*, categorias(id, nombre)")
      .in("id", savedIds)
      .eq("delete", false)
      .neq("estado", "oculta");

    if (categoryId !== "all") {
      req = req.eq("categoria_id", categoryId);
    }

    const { data, error } = await req;
    if (error) throw error;

    const term = query.trim().toLowerCase();
    const orderMap = new Map(savedIds.map((id, idx) => [id, idx]));

    const filtered = (data || [])
      .filter((h) => {
        if (!term) return true;
        const inTitle = (h.titulo || "").toLowerCase().includes(term);
        const inSub = (h.subtitulo || "").toLowerCase().includes(term);
        const inCat = (h.categorias?.nombre || "").toLowerCase().includes(term);
        return inTitle || inSub || inCat;
      })
      .sort((a, b) => (orderMap.get(a.id) ?? 999) - (orderMap.get(b.id) ?? 999));

    const profilesMap = await this.getPublicProfilesByIds(filtered.map((h) => h.creador_id));
    return filtered.map((h) => ({
      ...h,
      author: profilesMap[h.creador_id] || null,
    }));
  },

  // --- DETALLE DE HISTORIA, VISTAS, LIKES Y RESPUESTAS ---
  async getStoryById(storyId) {
    const { data: story, error: sErr } = await supabase
      .from("historias")
      .select("*, categorias(id, nombre)")
      .eq("id", storyId)
      .single();
    if (sErr) throw sErr;

    const [respRes, likesRes, viewsRes] = await Promise.all([
      supabase
        .from("respuestas")
        .select("*")
        .eq("historia_id", storyId)
        .order("created_at", { ascending: true }),
      supabase
        .from("me_gusta_historia")
        .select("*")
        .eq("historia_id", storyId),
      supabase
        .from("vistas")
        .select("id", { count: "exact", head: true })
        .eq("historia_id", storyId),
    ]);

    if (respRes.error) throw respRes.error;
    if (likesRes.error) throw likesRes.error;

    const responses = respRes.data || [];
    const responseIds = responses.map((r) => r.id);
    let responseLikes = [];

    if (responseIds.length) {
      const { data: rlData, error: rlErr } = await supabase
        .from("respuesta_me_gusta")
        .select("*")
        .in("respuesta_id", responseIds);
      if (rlErr) throw rlErr;
      responseLikes = rlData || [];
    }

    const authorIds = [story.creador_id, ...responses.map((r) => r.creador_id)];
    const profilesMap = await this.getPublicProfilesByIds(authorIds);

    return {
      story: {
        ...story,
        author: profilesMap[story.creador_id] || null,
      },
      responses: responses.map((r) => ({
        ...r,
        author: profilesMap[r.creador_id] || null,
      })),
      likes: likesRes.data || [],
      viewsCount: viewsRes.count || 0,
      responseLikes,
    };
  },

  async registerView(storyId, userId = null) {
    await supabase.from("vistas").insert({
      historia_id: storyId,
      usuario_id: userId,
    });
  },

  async toggleStoryLike(storyId, userId) {
    const { data: existing, error: selErr } = await supabase
      .from("me_gusta_historia")
      .select("id")
      .eq("historia_id", storyId)
      .eq("creador_id", userId)
      .maybeSingle();
    if (selErr) throw selErr;

    if (existing) {
      const { error: delErr } = await supabase
        .from("me_gusta_historia")
        .delete()
        .eq("id", existing.id);
      if (delErr) throw delErr;
      return false;
    }

    const { error: insErr } = await supabase
      .from("me_gusta_historia")
      .insert({ historia_id: storyId, creador_id: userId });
    if (insErr) throw insErr;
    return true;
  },

  async addResponse(payload) {
    const { error } = await supabase.from("respuestas").insert(payload);
    if (error) throw error;
  },

  async toggleResponseLike(responseId, userId) {
    const { data: existing, error: selErr } = await supabase
      .from("respuesta_me_gusta")
      .select("id")
      .eq("respuesta_id", responseId)
      .eq("creador_id", userId)
      .maybeSingle();
    if (selErr) throw selErr;

    if (existing) {
      const { error: delErr } = await supabase
        .from("respuesta_me_gusta")
        .delete()
        .eq("id", existing.id);
      if (delErr) throw delErr;
      return false;
    }

    const { error: insErr } = await supabase
      .from("respuesta_me_gusta")
      .insert({ respuesta_id: responseId, creador_id: userId });
    if (insErr) throw insErr;
    return true;
  },

  // --- SEGUIDORES, SILENCIAMIENTOS Y REPORTES ---
  async toggleFollowAuthor(followerId, targetAuthorId) {
    const { data: existing, error: selErr } = await supabase
      .from("seguidores")
      .select("id")
      .eq("creador_id", followerId)
      .eq("usuario_seguido_id", targetAuthorId)
      .maybeSingle();
    if (selErr) throw selErr;

    if (existing) {
      const { error: delErr } = await supabase.from("seguidores").delete().eq("id", existing.id);
      if (delErr) throw delErr;
      return false;
    }

    const { error: insErr } = await supabase
      .from("seguidores")
      .insert({ creador_id: followerId, usuario_seguido_id: targetAuthorId });
    if (insErr) throw insErr;
    return true;
  },

  async toggleFollowCategory(userId, categoryId) {
    const { data: existing, error: selErr } = await supabase
      .from("seguidores_de_gatos")
      .select("id")
      .eq("creador_id", userId)
      .eq("categoria_id", categoryId)
      .maybeSingle();
    if (selErr) throw selErr;

    if (existing) {
      const { error: delErr } = await supabase
        .from("seguidores_de_gatos")
        .delete()
        .eq("id", existing.id);
      if (delErr) throw delErr;
      return false;
    }

    const { error: insErr } = await supabase
      .from("seguidores_de_gatos")
      .insert({ creador_id: userId, categoria_id: categoryId });
    if (insErr) throw insErr;
    return true;
  },

  async muteAuthor(userId, targetAuthorId) {
    const { error } = await supabase
      .from("autores_silenciados")
      .upsert(
        { creador_id: userId, autor_silenciado_id: targetAuthorId },
        { onConflict: "creador_id,autor_silenciado_id" }
      );
    if (error) throw error;
  },

  async muteStory(userId, storyId) {
    const { error } = await supabase
      .from("publicaciones_silenciadas")
      .upsert(
        { creador_id: userId, historia_id: storyId },
        { onConflict: "creador_id,historia_id" }
      );
    if (error) throw error;
  },

  async getMutedItems(userId) {
    const [authorsRes, storiesRes] = await Promise.all([
      supabase
        .from("autores_silenciados")
        .select("id, autor_silenciado_id, created_at")
        .eq("creador_id", userId)
        .order("created_at", { ascending: false }),
      supabase
        .from("publicaciones_silenciadas")
        .select("id, historia_id, created_at, historias(id, titulo)")
        .eq("creador_id", userId)
        .order("created_at", { ascending: false }),
    ]);

    if (authorsRes.error) throw authorsRes.error;
    if (storiesRes.error) throw storiesRes.error;

    const mutedAuthorsRows = authorsRes.data || [];
    const mutedStoriesRows = storiesRes.data || [];
    const profilesMap = await this.getPublicProfilesByIds(
      mutedAuthorsRows.map((a) => a.autor_silenciado_id)
    );

    return {
      mutedAuthors: mutedAuthorsRows.map((row) => ({
        ...row,
        autorNombre:
          profilesMap[row.autor_silenciado_id]?.nombre ||
          `Autor ${row.autor_silenciado_id.slice(0, 8)}...`,
      })),
      mutedStories: mutedStoriesRows.map((row) => ({
        ...row,
        historiaTitulo:
          row.historias?.titulo || `Historia ${row.historia_id.slice(0, 8)}...`,
      })),
    };
  },

  async unmuteAuthor(muteRecordId, userId) {
    const { error } = await supabase
      .from("autores_silenciados")
      .delete()
      .eq("id", muteRecordId)
      .eq("creador_id", userId);
    if (error) throw error;
  },

  async unmuteStory(muteRecordId, userId) {
    const { error } = await supabase
      .from("publicaciones_silenciadas")
      .delete()
      .eq("id", muteRecordId)
      .eq("creador_id", userId);
    if (error) throw error;
  },

  async reportStory(userId, storyId, tipo = "Contenido inapropiado") {
    const { error } = await supabase.from("reportaje").insert({
      creador_id: userId,
      historia_id: storyId,
      tipo,
      revisado: false,
    });
    if (error) throw error;
  },

  async reportUser(reporterId, targetUserId, motivo) {
    if (!reporterId) throw new Error("Debes iniciar sesión para reportar un usuario.");
    if (reporterId === targetUserId) throw new Error("No puedes reportar tu propio perfil.");

    const { error } = await supabase.from("informar_al_usuario").insert({
      creador_id: reporterId,
      usuario_reportado_id: targetUserId,
      motivo: motivo.trim(),
      revisado: false,
    });
    if (error) throw error;
  },

  // --- PÁGINA DE AUTOR Y PÁGINA DE CATEGORÍA ---
  async getAuthorPageData(authorId, currentUserId = null) {
    const [profileRes, storiesRes, followersRes] = await Promise.all([
      supabase.from("perfiles_publicos").select("*").eq("id", authorId).single(),
      supabase
        .from("historias")
        .select("*, categorias(id, nombre)")
        .eq("creador_id", authorId)
        .eq("publicated", true)
        .eq("delete", false)
        .neq("estado", "oculta")
        .order("created_at", { ascending: false }),
      supabase.from("seguidores").select("creador_id").eq("usuario_seguido_id", authorId),
    ]);

    if (profileRes.error) throw profileRes.error;
    if (storiesRes.error) throw storiesRes.error;

    const followers = followersRes.data || [];
    const isFollowing = Boolean(
      currentUserId && followers.some((f) => f.creador_id === currentUserId)
    );

    return {
      author: profileRes.data,
      stories: (storiesRes.data || []).map((s) => ({ ...s, author: profileRes.data })),
      followersCount: followers.length,
      isFollowing,
    };
  },

  async getCategoryPageData(categoryId, currentUserId = null) {
    const [catRes, storiesRes, followersRes] = await Promise.all([
      supabase.from("categorias").select("*").eq("id", categoryId).single(),
      supabase
        .from("historias")
        .select("*, categorias(id, nombre)")
        .eq("categoria_id", categoryId)
        .eq("publicated", true)
        .eq("delete", false)
        .neq("estado", "oculta")
        .order("created_at", { ascending: false }),
      supabase.from("seguidores_de_gatos").select("creador_id").eq("categoria_id", categoryId),
    ]);

    if (catRes.error) throw catRes.error;
    if (storiesRes.error) throw storiesRes.error;

    const stories = storiesRes.data || [];
    const profilesMap = await this.getPublicProfilesByIds(stories.map((s) => s.creador_id));
    const followers = followersRes.data || [];
    const isFollowing = Boolean(
      currentUserId && followers.some((f) => f.creador_id === currentUserId)
    );

    return {
      category: catRes.data,
      stories: stories.map((s) => ({ ...s, author: profilesMap[s.creador_id] || null })),
      followersCount: followers.length,
      isFollowing,
    };
  },

  async getFollowingAuthors(userId) {
    const { data, error } = await supabase
      .from("seguidores")
      .select("id, usuario_seguido_id")
      .eq("creador_id", userId);
    if (error) throw error;
    const rows = data || [];
    const profilesMap = await this.getPublicProfilesByIds(rows.map((r) => r.usuario_seguido_id));
    return rows.map((r) => ({
      ...r,
      author: profilesMap[r.usuario_seguido_id] || null,
    }));
  },

  // --- STORAGE: SUBIR IMAGEN DE PORTADA ---
  async uploadStoryCover(userId, file) {
    if (!file) return "";

    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowedTypes.includes(file.type)) {
      throw new Error("Formato no admitido. Usa JPG, PNG, WEBP o GIF.");
    }

    const maxBytes = 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      throw new Error("La imagen supera el límite de 5 MB.");
    }

    const rawExt = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const ext = rawExt.replace(/[^a-z0-9]/g, "") || "jpg";
    const uniqueName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const filePath = `${userId}/${uniqueName}`;

    const { error: uploadError } = await supabase.storage
      .from("portadas-historias")
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type,
      });

    if (uploadError) throw uploadError;

    const { data } = supabase.storage
      .from("portadas-historias")
      .getPublicUrl(filePath);

    return data?.publicUrl || "";
  },

  // --- PANEL CREADOR Y ADMINISTRACIÓN ---
  async saveStory(payload, storyId = null) {
    if (storyId) {
      const { error } = await supabase
        .from("historias")
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq("id", storyId);
      if (error) throw error;
      return;
    }

    const { error } = await supabase.from("historias").insert(payload);
    if (error) throw error;
  },

  async softDeleteStory(storyId) {
    const { error } = await supabase
      .from("historias")
      .update({ delete: true })
      .eq("id", storyId);
    if (error) throw error;
  },

  async getCreatorDashboardData(userId) {
    const [metricsRes, summaryRes] = await Promise.all([
      supabase
        .from("metricas_historias")
        .select("*")
        .eq("creador_id", userId)
        .order("created_at", { ascending: false }),
      supabase
        .from("comparativa_creadores")
        .select("*")
        .eq("creador_id", userId)
        .maybeSingle(),
    ]);

    if (metricsRes.error) throw metricsRes.error;
    if (summaryRes.error) throw summaryRes.error;

    return {
      storiesMetrics: metricsRes.data || [],
      summary: summaryRes.data || {
        historias_publicadas: 0,
        visitas_totales: 0,
        me_gusta_totales: 0,
        promedio_vistas_por_historia: 0,
        promedio_vistas_otros_escritores: 0,
        diferencia_vs_otros: 0,
        variacion_porcentual_vs_otros: null,
      },
    };
  },

  async getReports() {
    const { data, error } = await supabase
      .from("reportaje")
      .select("*, historias(id, titulo)")
      .order("revisado", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  },

  async markReportReviewed(reportId) {
    const { error } = await supabase
      .from("reportaje")
      .update({ revisado: true })
      .eq("id", reportId);
    if (error) throw error;
  },

  async hideStoryByModeration(storyId, reportId) {
    const { error: hErr } = await supabase
      .from("historias")
      .update({ estado: "oculta", publicated: false })
      .eq("id", storyId);
    if (hErr) throw hErr;

    if (reportId) {
      await this.markReportReviewed(reportId);
    }
  },

  async getUserReports() {
    const { data, error } = await supabase
      .from("informar_al_usuario")
      .select("*")
      .order("revisado", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  },

  async markUserReportReviewed(reportId) {
    const { error } = await supabase
      .from("informar_al_usuario")
      .update({ revisado: true })
      .eq("id", reportId);
    if (error) throw error;
  },
};
