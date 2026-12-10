(function () {
  "use strict";

  /* =========================================================
     1. SECURITY, VALIDATION & STORAGE CONSTANTS
     ========================================================= */
  const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
  const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
  const API_BASE_URL = "http://127.0.0.1:8000";

  const STORAGE_KEYS = {
    LANG: "horus_ui_lang",
    THEME: "horus_theme_prefs",
    SIDEBAR: "horus_sidebar_collapsed",
    NOTES: "horus_research_notes",
    SAVED_SIGNS: "horus_saved_signs_ids",
    HISTORY_META: "horus_translation_history_meta",
  };

  /**
   * Escapes dynamic strings before injecting into HTML templates to prevent XSS.
   */
  function escapeHTML(str) {
  if (str == null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
  }

  /**
   * Validates the structural integrity of a stored inscription record.
   */
  function isValidInscriptionRecord(item) {
    return (
      item &&
      typeof item === "object" &&
      typeof item.id === "string" &&
      item.title &&
      typeof item.title === "object" &&
      Array.isArray(item.signs) &&
      item.signs.length > 0
    );
  }

  /* =========================================================
     2. NETWORK, OBJECT URL & INDEXEDDB STORAGE
     ========================================================= */
  function debounce(fn, delay) {
    let timer = null;
    const debounced = function (...args) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn.apply(this, args);
      }, delay);
    };
    debounced.cancel = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };
    return debounced;
  }

  let activeController = null;
  const allocatedObjectUrls = new Set();

  function cancelActiveRequests() {
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
  }

  function revokeAllObjectUrls() {
    allocatedObjectUrls.forEach((url) => {
      try {
        URL.revokeObjectURL(url);
      } catch (_) {}
    });
    allocatedObjectUrls.clear();
  }

  /**
   * Lightweight IndexedDB wrapper for storing compressed inscription images
   * without exhausting the 5MB localStorage quota.
   */
  const ImageStoreDB = {
    dbName: "HorusEyeWorkspaceDB",
    storeName: "historyImages",
    open() {
      return new Promise((resolve, reject) => {
        if (!window.indexedDB) {
          reject(new Error("IndexedDB not supported"));
          return;
        }
        const req = indexedDB.open(this.dbName, 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(this.storeName)) {
            db.createObjectStore(this.storeName);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    },
    async put(id, dataUrl) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.storeName, "readwrite");
        tx.objectStore(this.storeName).put(dataUrl, id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
    async get(id) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.storeName, "readonly");
        const req = tx.objectStore(this.storeName).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    },
    async remove(id) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.storeName, "readwrite");
        tx.objectStore(this.storeName).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
  };

  /* =========================================================
     3. INTERNATIONALIZATION (I18N) DICTIONARY (AR, EN, ES, FR, TR)
     ========================================================= */
  const I18N = {
    ar: {
      dir: "rtl",
      langLabel: "العربية",
      pageTitle: "عين حورس | HORUS EYE — مساحة البحث الهيروغليفية",
      brandName: "عين حورس",
      searchPlaceholder: "ابحث في أبحاثك",
      personalWorkspace: "عين حورس",
      myResearch: "مساحة العمل",
      navOverview: "بوابة حورس",
      navRoyalArchives: "ديوان العرش",
      royalArchivesTitle: "ديوان العرش",
      royalArchivesSubtitle: "سجلّ ملوك مصر وأسرها وآثارها عبر العصور.",
      royalArchivesIntro: "من هنا تبدأ رحلة استكشاف العصور الملكية المصرية، والأسر الحاكمة، وسِيَر الملوك وآثارهم ونقوشهم.",
      royalArchivesStatus: "يجري تجهيز السجل الملكي",
      navTranslation: "الترجمة",
      navHistory: "دار البرديات",
      navLibrary: "سجل النقوش",
      navExplorer: "قاموس الهيروغليفية",
      navProjects: "أبحاثي",
      navHelp: "المساعدة ودليل الميدان",
      cautionTitle: "قراءة، وليست حكماً",
      cautionText: "راجع العلامات غير المؤكدة قبل أن تستشهد بها.",
      loginBtn: "تسجيل الدخول",
      authSecurityNote:
        "وضع المعاينة المحلي: عند ربط الخادم الخلفي تُدار الجلسة عبر الكوكيز الآمنة من الخادم.",
      logoutBtn: "تسجيل الخروج",
      sessionBadge: "جلسة نشطة",
      welcomeBack: "أهلاً بعودتك",
      welcomeSub: "تابع ما بدأت، أو ابدأ قراءة نقش جديد.",
      startReading: "ابدأ قراءة جديدة",
      dragHere: "اسحب صورة النقش إلى هنا",
      orChoose: "أو اختر صورة من جهازك",
      chooseImg: "اختيار صورة",
      uploadLimits: "الحد الأقصى 10 ميغابايت · JPG, PNG, WEBP",
      privacyLocal: "صورتك ليست منشورة: تُستخدم للتحليل داخل مساحة عملك فقط.",
      tipsTitle: "صورة أفضل، قراءة أوضح",
      tip1: "ضوء متوازن",
      tip2: "النقش في مواجهة الكاميرا",
      tip3: "تفاصيل واضحة",
      recentTranslations: "آخر الترجمات",
      viewAll: "عرض الكل",
      fromLibrary: "من مكتبتي",
      disclaimer: "أداة تعليمية مساعدة؛ لا تغني عن قراءة المتخصصين.",
      statusOk: "قراءة مقبولة",
      statusWarn: "تحتاج مراجعة",
      statusInfo: "علامات مكتشفة",
      analyzeNow: "تحليل في الاستوديو",
      studioTitle: "استوديو الترجمة الهيروغليفية",
      studioSub: "افحص العلامات المكتشفة، اتجاه القراءة، والنقحرة الصوتية.",
      selectInscription: "اختر نقشاً للمعاينة",
      readingDir: "اتجاه القراءة",
      dirRtl: "يمين إلى يسار",
      dirLtr: "يسار إلى يمين",
      dirVert: "عمودي",
      translateNowBtn: "ترجمة النقش الآن",
      translatingBtn: "جارٍ تحليل النقش...",
      demoModeBadge: "وضع معاينة تجريبي (الخادم غير متصل)",
      detectedSigns: "العلامات المكتشفة (اضغط للتفاصيل)",
      phoneticVal: "القيمة الصوتية",
      gardinerCode: "رمز غاردينر",
      meaning: "الدلالة",
      researcherNotes: "ملاحظات الباحث",
      saveNotes: "حفظ الملاحظات",
      savedNoteBadge: "محفوظة في مساحة عملك",
      fullTranslationHeading: "الترجمة الكاملة للنقش",
      transliterationLabel: "النقحرة الصوتية الكاملة",
      literalMeaningLabel: "المعنى الإجمالي",
      signBreakdownHeading: "تفاصيل العلامة المحددة",
      historyTitle: "سجل الصور المترجمة",
      historySub: "أرشيف تلقائي لكل النقوش التي قمت بترجمتها في الاستوديو.",
      historyEmpty:
        "لم تقم بترجمة أي صورة بعد. ارفع نقشاً في الاستوديو واضغط «ترجمة النقش الآن».",
      deleteItem: "حذف",
      libraryTitle: "مكتبتي للعلامات المحفوظة",
      librarySub: "مجموعة العلامات والنقوش المعتمدة في أبحاثك.",
      filterAll: "الكل",
      filterSacred: "رموز مقدسة",
      filterNature: "الطبيعة والسماء",
      filterFauna: "الطيور والكائنات",
      explorerTitle: "مستكشف علامات غاردينر",
      explorerSub: "ابحث في تصنيف العلامات الهيروغليفية وأضفها إلى مكتبتك.",
      explorerSearchPh: "ابحث برمز غاردينر أو المعنى...",
      saveToLib: "حفظ بالمكتبة",
      savedInLib: "محفوظة",
      projectsTitle: "المشاريع البحثية",
      projectsSub: "إدارة المسوحات الأثرية ومجموعات النقوش الميدانية.",
      newProject: "مشروع جديد",
      projectNameLabel: "اسم المشروع",
      projectSiteLabel: "الموقع الأثري",
      createBtn: "إنشاء المشروع",
      helpTitle: "المساعدة ودليل الميدان",
      helpSub: "معايير التصوير الميداني، تصنيف غاردينر، وأمن البيانات.",
      noResults: "لا توجد نتائج مطابقة.",
      invalidFileType: "نوع الملف غير مدعوم. يُسمح فقط بـ JPG و PNG و WEBP.",
      invalidFileSize: "حجم الملف يتجاوز الحد الأقصى المسموح به (10 ميغابايت).",
      storageError: "تعذّر الحفظ في المتصفح (تحقق من إعدادات الخصوصية أو المساحة).",
      uploadReadyToast: "تم تحميل الصورة — اضغط «ترجمة النقش الآن» للتحليل والحفظ.",
      translatedSavedToast: "تمت الترجمة وحُفظت في «سجل الترجمات».",
      translatedDemoToast: "تمت المعاينة التجريبية وحُفظت في «سجل الترجمات».",
      notifEmpty: "كل الإشعارات مقروءة.",
      notif1: "اكتمل تحليل نقش الحجر الجيري بنسبة ثقة 94%.",
      notif2: "تم تمييز علامتين للمراجعة في نقش جدار المعبد.",
      markRead: "تحديد كمقروء",
      themeHeading: "المظهر",
      themeLight: "نهاري",
      themeDark: "ليلي",
      primaryColorHeading: "اللون الأساسي",
      fontHeading: "الخط",
      footerWorkspaceTitle: "مساحة العمل",
      footerResearchTitle: "الأبحاث والمشاريع",
      footerResourcesTitle: "المراجع والدعم",
      footerGardinerLink: "فهرس غاردينر",
      footerSavedGlyphsLink: "الرموز المعتمدة",
      footerPrivacyLink: "خصوصية التحليل",
      footerFieldTipsLink: "معايير التصوير",
      footerTagline: "قراءة النقوش بالذكاء الاصطناعي",
      footerRights: "© 2026 عين حورس (HORUS EYE) — جميع الحقوق محفوظة.",
      kingsSectionTitle: "ملوك مصر العظام وأخبارهم",
      kingsSectionSub: "أبرز حكام الحضارة المصرية القديمة وأهم إنجازاتهم الأثرية.",
      kingEraLabel: "العصر / الأسرة",
      kingCartoucheLabel: "الاسم الملكي (الخرطوش)",
      kingAchievementsLabel: "أبرز الأخبار والإنجازات",
      readKingBio: "التفاصيل والخرطوش",
      renderErrorTitle: "حدث خطأ غير متوقع أثناء عرض الصفحة",
      ariaOpenSidebar: "فتح القائمة الجانبية",
      ariaChooseLang: "اختر اللغة",
      ariaNotifications: "الإشعارات",
      ariaPrimaryNav: "التنقل الرئيسي لمساحة العمل",
      ariaMainSections: "الأقسام الرئيسية",
        navNameWriter: "اكتب اسمك ",
      nameWriterTitle: "اكتب اسمك ",
      nameWriterSub: "حوّل اسمك إلى رموز هيروغليفية صوتية داخل خرطوش ملكي فرعوني.",
      nameInputLabel: "اكتب الاسم (بالعربية أو الإنجليزية)",
      nameInputPh: "مثال: محمود أو Mahmoud",
      cartoucheStyleLabel: "عرض داخل خرطوش ملكي",
      copyGlyphsBtn: "نسخ الرموز الهيروغليفية",
      copiedGlyphsToast: "تم نسخ الاسم !",
      nameWriterNote: "تعتمد الكتابة على المقابل الصوتي الأحادي في الهيروغليفية (نظام ألفبائي مبسط).",
    },
    en: {
      dir: "ltr",
      langLabel: "English",
      pageTitle: "HORUS EYE — Hieroglyphic Research Workspace",
      brandName: "HORUS EYE",
      searchPlaceholder: "Search your research",
      personalWorkspace: "Personal Workspace",
      myResearch: "My Research",
      navOverview: "Overview",
      navRoyalArchives: "Royal Archives",
      royalArchivesTitle: "The Royal Archives",
      royalArchivesSubtitle: "A record of Egypt’s kings, dynasties, and monuments across the ages.",
      royalArchivesIntro: "Explore the royal periods of ancient Egypt, its ruling dynasties, the lives of its kings, and their monuments and inscriptions.",
      royalArchivesStatus: "Royal records are being prepared",
      navTranslation: "Translation",
      navHistory: "Translation History",
      navLibrary: "My Library",
      navExplorer: "Sign Explorer",
      navProjects: "Projects",
      navHelp: "Help & Field Guide",
      cautionTitle: "A reading, not a verdict",
      cautionText: "Review uncertain signs before citing them in your work.",
      loginBtn: "Sign In",
      authSecurityNote:
        "Local preview mode: server-managed sessions activate once connected to the backend API.",
      logoutBtn: "Sign Out",
      sessionBadge: "Active Session",
      welcomeBack: "Welcome back",
      welcomeSub:
        "Continue where you left off, or start reading a new inscription.",
      startReading: "Start a New Reading",
      dragHere: "Drag inscription image here",
      orChoose: "or choose an image from your device",
      chooseImg: "Choose Image",
      uploadLimits: "Max size 10 MB · JPG, PNG, WEBP",
      privacyLocal:
        "Your image is private: used only for analysis inside your workspace.",
      tipsTitle: "Better Photo, Clearer Reading",
      tip1: "Balanced lighting",
      tip2: "Inscription facing the camera",
      tip3: "Crisp surface details",
      recentTranslations: "Recent Translations",
      viewAll: "View All",
      fromLibrary: "From My Library",
      disclaimer:
        "An educational aid; does not replace specialist epigraphic review.",
      statusOk: "Acceptable Reading",
      statusWarn: "Needs Review",
      statusInfo: "Signs Detected",
      analyzeNow: "Open in Studio",
      studioTitle: "Hieroglyphic Translation Studio",
      studioSub:
        "Inspect detected signs, reading direction, and phonetic transliteration.",
      selectInscription: "Select Inscription",
      readingDir: "Reading Direction",
      dirRtl: "Right to Left",
      dirLtr: "Left to Right",
      dirVert: "Vertical Column",
      translateNowBtn: "Translate Inscription",
      translatingBtn: "Analyzing inscription...",
      demoModeBadge: "Demo Preview Mode (Backend offline)",
      detectedSigns: "Detected Signs (Click to inspect)",
      phoneticVal: "Phonetic Value",
      gardinerCode: "Gardiner Code",
      meaning: "Meaning",
      researcherNotes: "Researcher Notes",
      saveNotes: "Save Notes",
      savedNoteBadge: "Saved in your workspace",
      fullTranslationHeading: "Full Inscription Translation",
      transliterationLabel: "Full Transliteration",
      literalMeaningLabel: "Overall Meaning",
      signBreakdownHeading: "Selected Sign Details",
      historyTitle: "Translated Images Archive",
      historySub:
        "Automatic log of every inscription you translated in the studio.",
      historyEmpty:
        "No translated images yet. Upload an inscription in the Studio and click Translate.",
      deleteItem: "Delete",
      libraryTitle: "My Saved Signs Library",
      librarySub: "Curated glyphs and verified inscriptions in your workspace.",
      filterAll: "All",
      filterSacred: "Sacred Symbols",
      filterNature: "Nature & Sky",
      filterFauna: "Birds & Fauna",
      explorerTitle: "Gardiner Sign Explorer",
      explorerSub:
        "Browse hieroglyphic classifications and save signs to your library.",
      explorerSearchPh: "Search by Gardiner code or meaning...",
      saveToLib: "Save to Library",
      savedInLib: "Saved",
      projectsTitle: "Research Projects",
      projectsSub:
        "Organize archaeological surveys and temple inscription sets.",
      newProject: "New Project",
      projectNameLabel: "Project Name",
      projectSiteLabel: "Archaeological Site",
      createBtn: "Create Project",
      helpTitle: "Help & Field Guide",
      helpSub:
        "Field photography standards, Gardiner index, and security architecture.",
      noResults: "No matching results found.",
      invalidFileType:
        "Unsupported file type. Only JPG, PNG, and WEBP are allowed.",
      invalidFileSize: "File exceeds the 10 MB maximum size limit.",
      storageError:
        "Could not save to browser storage (check privacy settings or quota).",
      uploadReadyToast:
        "Image loaded — click Translate Inscription to analyze and archive.",
      translatedSavedToast: "Translated & saved to Translation History.",
      translatedDemoToast: "Demo preview generated & saved to History.",
      notifEmpty: "All notifications read.",
      notif1: "Limestone inscription analysis completed (94% confidence).",
      notif2: "2 uncertain signs flagged in Temple Wall Detail.",
      markRead: "Mark all read",
      themeHeading: "Theme",
      themeLight: "Light",
      themeDark: "Dark",
      primaryColorHeading: "Primary Color",
      fontHeading: "Font",
      footerWorkspaceTitle: "Workspace",
      footerResearchTitle: "Research & Projects",
      footerResourcesTitle: "Resources & Support",
      footerGardinerLink: "Gardiner Index",
      footerSavedGlyphsLink: "Verified Glyphs",
      footerPrivacyLink: "Analysis Privacy",
      footerFieldTipsLink: "Field Standards",
      footerTagline: "AI Hieroglyphic Epigraphy",
      footerRights: "© 2026 HORUS EYE — All rights reserved.",
      kingsSectionTitle: "Great Pharaohs of Egypt",
      kingsSectionSub:
        "Prominent rulers of Ancient Egypt and their archaeological legacy.",
      kingEraLabel: "Dynasty / Era",
      kingCartoucheLabel: "Royal Cartouche",
      kingAchievementsLabel: "Historical Highlights",
      readKingBio: "Details & Cartouche",
      renderErrorTitle: "Unexpected rendering error",
      ariaOpenSidebar: "Open sidebar",
      ariaChooseLang: "Choose language",
      ariaNotifications: "Notifications",
      ariaPrimaryNav: "Primary workspace navigation",
      ariaMainSections: "Main sections",
      navNameWriter: "Write Your Name",
      nameWriterTitle: "Write Your Name in Hieroglyphs",
      nameWriterSub: "Transliterate your name into Egyptian hieroglyphs inside a royal cartouche.",
      nameInputLabel: "Enter your name (Arabic or English)",
      nameInputPh: "e.g., Mahmoud or محمود",
      cartoucheStyleLabel: "Display inside Royal Cartouche",
      copyGlyphsBtn: "Copy Hieroglyphs",
      copiedGlyphsToast: "Hieroglyphic name copied!",
      nameWriterNote: "Based on uniliteral phonetic hieroglyphic signs.",
    },
    es: {
      dir: "ltr",
      langLabel: "Español",
      pageTitle: "OJO DE HORUS | HORUS EYE — Espacio Jeroglífico",
      brandName: "OJO DE HORUS",
      searchPlaceholder: "Busca en tus investigaciones",
      personalWorkspace: "Espacio Personal",
      myResearch: "Mis Investigaciones",
      navOverview: "Resumen",
      navRoyalArchives: "Archivos Reales",
      royalArchivesTitle: "Los Archivos Reales",
      royalArchivesSubtitle: "Un registro de los reyes, dinastías y monumentos de Egipto a través de los siglos.",
      royalArchivesIntro: "Explora los periodos reales del antiguo Egipto, sus dinastías, la vida de sus reyes y sus monumentos e inscripciones.",
      royalArchivesStatus: "Preparando los registros reales",
      navTranslation: "Traducción",
      navHistory: "Historial de Traducciones",
      navLibrary: "Mi Biblioteca",
      navExplorer: "Explorador de Signos",
      navProjects: "Proyectos",
      navHelp: "Ayuda y Guía de Campo",
      cautionTitle: "Lectura, no veredicto",
      cautionText: "Revisa los signos inciertos antes de citarlos.",
      loginBtn: "Iniciar sesión",
      authSecurityNote:
        "Modo de vista previa local: las sesiones del servidor se activan al conectar la API.",
      logoutBtn: "Cerrar sesión",
      sessionBadge: "Sesión Activa",
      welcomeBack: "Bienvenido de nuevo",
      welcomeSub: "Continúa donde lo dejaste o inicia una nueva lectura.",
      startReading: "Iniciar nueva lectura",
      dragHere: "Arrastra la imagen del relieve aquí",
      orChoose: "o selecciona una imagen de tu dispositivo",
      chooseImg: "Elegir imagen",
      uploadLimits: "Máximo 10 MB · JPG, PNG, WEBP",
      privacyLocal:
        "Tu imagen es privada: solo se analiza dentro de tu espacio.",
      tipsTitle: "Mejor foto, lectura más clara",
      tip1: "Iluminación equilibrada",
      tip2: "Inscripción frente a la cámara",
      tip3: "Detalles nítidos",
      recentTranslations: "Traducciones recientes",
      viewAll: "Ver todo",
      fromLibrary: "De mi biblioteca",
      disclaimer:
        "Herramienta educativa; no sustituye el análisis de especialistas.",
      statusOk: "Lectura aceptable",
      statusWarn: "Requiere revisión",
      statusInfo: "Signos detectados",
      analyzeNow: "Abrir en Estudio",
      studioTitle: "Estudio de Traducción Jeroglífica",
      studioSub: "Inspecciona signos detectados, dirección y transliteración.",
      selectInscription: "Seleccionar inscripción",
      readingDir: "Dirección de lectura",
      dirRtl: "Derecha a izquierda",
      dirLtr: "Izquierda a derecha",
      dirVert: "Columna vertical",
      translateNowBtn: "Traducir inscripción",
      translatingBtn: "Analizando inscripción...",
      demoModeBadge: "Modo Demo (Servidor desconectado)",
      detectedSigns: "Signos detectados",
      phoneticVal: "Valor fonético",
      gardinerCode: "Código Gardiner",
      meaning: "Significado",
      researcherNotes: "Notas del investigador",
      saveNotes: "Guardar notas",
      savedNoteBadge: "Guardado en tu espacio",
      fullTranslationHeading: "Traducción completa de la inscripción",
      transliterationLabel: "Transliteración completa",
      literalMeaningLabel: "Significado general",
      signBreakdownHeading: "Detalles del signo seleccionado",
      historyTitle: "Archivo de Imágenes Traducidas",
      historySub:
        "Registro automático de cada inscripción traducida en el estudio.",
      historyEmpty:
        "Aún no hay imágenes traducidas. Sube un relieve y pulsa Traducir.",
      deleteItem: "Eliminar",
      libraryTitle: "Mi Biblioteca de Signos",
      librarySub: "Glifos e inscripciones guardadas en tu espacio.",
      filterAll: "Todos",
      filterSacred: "Símbolos sagrados",
      filterNature: "Naturaleza y cielo",
      filterFauna: "Aves y fauna",
      explorerTitle: "Explorador de Signos Gardiner",
      explorerSub: "Explora clasificaciones jeroglíficas y guárdalas.",
      explorerSearchPh: "Buscar por código Gardiner o significado...",
      saveToLib: "Guardar",
      savedInLib: "Guardado",
      projectsTitle: "Proyectos de Investigación",
      projectsSub: "Gestiona campañas arqueológicas y conjuntos epigráficos.",
      newProject: "Nuevo proyecto",
      projectNameLabel: "Nombre del proyecto",
      projectSiteLabel: "Sitio arqueológico",
      createBtn: "Crear proyecto",
      helpTitle: "Ayuda y Guía de Campo",
      helpSub: "Guía fotográfica, índice Gardiner y seguridad de sesión.",
      noResults: "No se encontraron resultados.",
      invalidFileType: "Tipo no compatible. Solo JPG, PNG y WEBP.",
      invalidFileSize: "El archivo supera el límite de 10 MB.",
      storageError:
        "No se pudo guardar en el navegador (revisa privacidad o espacio).",
      uploadReadyToast:
        "Imagen cargada — pulsa Traducir inscripción para analizar y guardar.",
      translatedSavedToast: "Traducido y guardado en el historial.",
      translatedDemoToast: "Vista previa demo guardada en el historial.",
      notifEmpty: "Todas las notificaciones leídas.",
      notif1: "Análisis del relieve calizo completado (94%).",
      notif2: "2 signos marcados para revisión en muro del templo.",
      markRead: "Marcar como leídas",
      themeHeading: "Tema",
      themeLight: "Claro",
      themeDark: "Oscuro",
      primaryColorHeading: "Color principal",
      fontHeading: "Fuente",
      footerWorkspaceTitle: "Espacio de trabajo",
      footerResearchTitle: "Investigación y proyectos",
      footerResourcesTitle: "Recursos y soporte",
      footerGardinerLink: "Índice Gardiner",
      footerSavedGlyphsLink: "Glifos verificados",
      footerPrivacyLink: "Privacidad de análisis",
      footerFieldTipsLink: "Estándares de campo",
      footerTagline: "Epigrafía jeroglífica con IA",
      footerRights:
        "© 2026 OJO DE HORUS (HORUS EYE) — Todos los derechos reservados.",
      kingsSectionTitle: "Grandes Faraones de Egipto",
      kingsSectionSub:
        "Gobernantes destacados del Antiguo Egipto y su legado.",
      kingEraLabel: "Dinastía / Era",
      kingCartoucheLabel: "Cartucho Real",
      kingAchievementsLabel: "Hitos Históricos",
      readKingBio: "Detalles y Cartucho",
      renderErrorTitle: "Error inesperado al mostrar la página",
      ariaOpenSidebar: "Abrir menú lateral",
      ariaChooseLang: "Elegir idioma",
      ariaNotifications: "Notificaciones",
      ariaPrimaryNav: "Navegación principal",
      ariaMainSections: "Secciones principales",
      navNameWriter: "Tu nombre en jeroglíficos",
      nameWriterTitle: "Escribe tu nombre en jeroglíficos",
      nameWriterSub: "Convierte tu nombre en símbolos jeroglíficos dentro de un cartucho real.",
      nameInputLabel: "Escribe tu nombre (árabe o inglés)",
      nameInputPh: "Ej.: Mahmoud o محمود",
      cartoucheStyleLabel: "Mostrar en cartucho real",
      copyGlyphsBtn: "Copiar jeroglíficos",
      copiedGlyphsToast: "¡Nombre jeroglífico copiado!",
      nameWriterNote: "Basado en signos fonéticos unilíteros del egipcio antiguo.",
    },
    fr: {
      dir: "ltr",
      langLabel: "Français",
      pageTitle: "ŒIL D’HORUS | HORUS EYE — Espace Hiéroglyphique",
      brandName: "ŒIL D’HORUS",
      searchPlaceholder: "Rechercher dans vos travaux",
      personalWorkspace: "Espace Personnel",
      myResearch: "Mes Recherches",
      navOverview: "Aperçu",
      navRoyalArchives: "Archives Royales",
      royalArchivesTitle: "Les Archives Royales",
      royalArchivesSubtitle: "Les rois, les dynasties et les monuments d’Égypte à travers les âges.",
      royalArchivesIntro: "Explorez les périodes royales de l’Égypte ancienne, ses dynasties, la vie de ses souverains, leurs monuments et leurs inscriptions.",
      royalArchivesStatus: "Préparation des archives royales",
      navTranslation: "Traduction",
      navHistory: "Historique des Traductions",
      navLibrary: "Ma Bibliothèque",
      navExplorer: "Explorateur de Signes",
      navProjects: "Projets",
      navHelp: "Aide & Guide de Terrain",
      cautionTitle: "Une lecture, pas un verdict",
      cautionText: "Vérifiez les signes incertains avant de les citer.",
      loginBtn: "Se connecter",
      authSecurityNote:
        "Mode aperçu local : les sessions serveur s’activent dès la connexion à l’API.",
      logoutBtn: "Se déconnecter",
      sessionBadge: "Session Active",
      welcomeBack: "Bon retour",
      welcomeSub: "Reprenez vos analyses ou commencez une nouvelle lecture.",
      startReading: "Nouvelle lecture",
      dragHere: "Glissez l’image du relief ici",
      orChoose: "ou choisissez une image sur votre appareil",
      chooseImg: "Choisir une image",
      uploadLimits: "Max 10 Mo · JPG, PNG, WEBP",
      privacyLocal: "Votre image reste privée dans votre espace de travail.",
      tipsTitle: "Meilleure photo, lecture plus claire",
      tip1: "Lumière équilibrée",
      tip2: "Inscription face à la caméra",
      tip3: "Détails nets",
      recentTranslations: "Traductions récentes",
      viewAll: "Tout voir",
      fromLibrary: "De ma bibliothèque",
      disclaimer:
        "Outil pédagogique ; ne remplace pas l’avis d’un épigraphiste.",
      statusOk: "Lecture fiable",
      statusWarn: "À réviser",
      statusInfo: "Signes détectés",
      analyzeNow: "Ouvrir dans le Studio",
      studioTitle: "Studio de Traduction Hiéroglyphique",
      studioSub:
        "Inspectez les signes détectés, le sens de lecture et la translittération.",
      selectInscription: "Choisir une inscription",
      readingDir: "Sens de lecture",
      dirRtl: "Droite à gauche",
      dirLtr: "Gauche à droite",
      dirVert: "Colonne verticale",
      translateNowBtn: "Traduire l’inscription",
      translatingBtn: "Analyse en cours...",
      demoModeBadge: "Mode Démo (Serveur hors ligne)",
      detectedSigns: "Signes détectés",
      phoneticVal: "Valeur phonétique",
      gardinerCode: "Code Gardiner",
      meaning: "Signification",
      researcherNotes: "Notes du chercheur",
      saveNotes: "Enregistrer",
      savedNoteBadge: "Enregistré dans votre espace",
      fullTranslationHeading: "Traduction complète de l’inscription",
      transliterationLabel: "Translittération complète",
      literalMeaningLabel: "Sens général",
      signBreakdownHeading: "Détails du signe sélectionné",
      historyTitle: "Archive des Images Traduites",
      historySub:
        "Journal automatique de chaque inscription traduite au studio.",
      historyEmpty:
        "Aucune image traduite pour le moment. Importez un relief et cliquez sur Traduire.",
      deleteItem: "Supprimer",
      libraryTitle: "Ma Bibliothèque de Signes",
      librarySub: "Glyphes et inscriptions enregistrés dans votre espace.",
      filterAll: "Tous",
      filterSacred: "Symboles sacrés",
      filterNature: "Nature et ciel",
      filterFauna: "Oiseaux et faune",
      explorerTitle: "Explorateur de Signes Gardiner",
      explorerSub:
        "Parcourez la classification Gardiner et sauvegardez vos signes.",
      explorerSearchPh: "Rechercher par code Gardiner ou sens...",
      saveToLib: "Sauvegarder",
      savedInLib: "Enregistré",
      projectsTitle: "Projets de Recherche",
      projectsSub: "Organisez vos relevés archéologiques et corpus.",
      newProject: "Nouveau projet",
      projectNameLabel: "Nom du projet",
      projectSiteLabel: "Site archéologique",
      createBtn: "Créer le projet",
      helpTitle: "Aide & Guide de Terrain",
      helpSub: "Conseils photo, index Gardiner et architecture de sécurité.",
      noResults: "Aucun résultat trouvé.",
      invalidFileType: "Format non supporté. JPG, PNG et WEBP uniquement.",
      invalidFileSize: "Le fichier dépasse la limite de 10 Mo.",
      storageError:
        "Impossible d’enregistrer dans le navigateur (quota ou confidentialité).",
      uploadReadyToast:
        "Image chargée — cliquez sur Traduire l’inscription pour analyser.",
      translatedSavedToast: "Traduit et enregistré dans l’historique.",
      translatedDemoToast: "Aperçu démo enregistré dans l’historique.",
      notifEmpty: "Toutes les notifications sont lues.",
      notif1: "Analyse du relief calcaire terminée (94 %).",
      notif2: "2 signes signalés pour révision sur le mur du temple.",
      markRead: "Tout marquer lu",
      themeHeading: "Thème",
      themeLight: "Clair",
      themeDark: "Sombre",
      primaryColorHeading: "Couleur principale",
      fontHeading: "Police",
      footerWorkspaceTitle: "Espace de travail",
      footerResearchTitle: "Recherches et projets",
      footerResourcesTitle: "Ressources et support",
      footerGardinerLink: "Index Gardiner",
      footerSavedGlyphsLink: "Glyphes vérifiés",
      footerPrivacyLink: "Confidentialité",
      footerFieldTipsLink: "Normes photo",
      footerTagline: "Épigraphie hiéroglyphique IA",
      footerRights: "© 2026 ŒIL D’HORUS (HORUS EYE) — Tous droits réservés.",
      kingsSectionTitle: "Grands Pharaons d’Égypte",
      kingsSectionSub:
        "Souverains majeurs de l’Égypte antique et leur héritage.",
      kingEraLabel: "Dynastie / Époque",
      kingCartoucheLabel: "Cartouche Royal",
      kingAchievementsLabel: "Faits Marquants",
      readKingBio: "Détails & Cartouche",
      renderErrorTitle: "Erreur d’affichage inattendue",
      ariaOpenSidebar: "Ouvrir le menu latéral",
      ariaChooseLang: "Choisir la langue",
      ariaNotifications: "Notifications",
      ariaPrimaryNav: "Navigation principale",
      ariaMainSections: "Sections principales",
      navNameWriter: "Votre nom en hiéroglyphes",
      nameWriterTitle: "Écrivez votre nom en hiéroglyphes",
      nameWriterSub: "Transcrivez votre nom en hiéroglyphes dans un cartouche royal.",
      nameInputLabel: "Entrez votre nom (arabe ou anglais)",
      nameInputPh: "Ex. : Mahmoud ou محمود",
      cartoucheStyleLabel: "Afficher dans un cartouche royal",
      copyGlyphsBtn: "Copier les hiéroglyphes",
      copiedGlyphsToast: "Nom hiéroglyphique copié !",
      nameWriterNote: "Basé sur les signes phonétiques unilitères.",
    },
    tr: {
      dir: "ltr",
      langLabel: "Türkçe",
      pageTitle: "HORUS GÖZÜ | HORUS EYE — Hiyeroglif Çalışma Alanı",
      brandName: "HORUS GÖZÜ",
      searchPlaceholder: "Araştırmalarınızda arayın",
      personalWorkspace: "Kişisel Çalışma Alanı",
      myResearch: "Araştırmalarım",
      navOverview: "Genel Bakış",
      navRoyalArchives: "Kraliyet Arşivi",
      royalArchivesTitle: "Kraliyet Arşivi",
      royalArchivesSubtitle: "Çağlar boyunca Mısır kralları, hanedanları ve anıtlarının kaydı.",
      royalArchivesIntro: "Eski Mısır’ın krallık dönemlerini, hanedanlarını, hükümdarların yaşamlarını, anıtlarını ve yazıtlarını keşfedin.",
      royalArchivesStatus: "Kraliyet kayıtları hazırlanıyor",
      navTranslation: "Çeviri",
      navHistory: "Çeviri Geçmişi",
      navLibrary: "Kütüphanem",
      navExplorer: "İşaret Gezgini",
      navProjects: "Projeler",
      navHelp: "Yardım ve Saha Rehberi",
      cautionTitle: "Okumadır, kesin hüküm değil",
      cautionText: "Alıntı yapmadan önce belirsiz işaretleri gözden geçirin.",
      loginBtn: "Giriş Yap",
      authSecurityNote:
        "Yerel önizleme modu: sunucu oturumları API bağlantısıyla etkinleşir.",
      logoutBtn: "Çıkış Yap",
      sessionBadge: "Aktif Oturum",
      welcomeBack: "Tekrar hoş geldiniz",
      welcomeSub:
        "Kaldığınız yerden devam edin veya yeni bir yazıt okumaya başlayın.",
      startReading: "Yeni Okuma Başlat",
      dragHere: "Yazıt görselini buraya sürükleyin",
      orChoose: "veya cihazınızdan bir görsel seçin",
      chooseImg: "Görsel Seç",
      uploadLimits: "Maksimum 10 MB · JPG, PNG, WEBP",
      privacyLocal:
        "Görseliniz gizlidir: yalnızca çalışma alanınızda analiz edilir.",
      tipsTitle: "Daha İyi Fotoğraf, Daha Net Okuma",
      tip1: "Dengeli aydınlatma",
      tip2: "Yazıt kameraya dönük",
      tip3: "Net yüzey detayları",
      recentTranslations: "Son Çeviriler",
      viewAll: "Tümünü Gör",
      fromLibrary: "Kütüphanemden",
      disclaimer:
        "Eğitici yardımcı araçtır; uzman epigrafi incelemesinin yerini almaz.",
      statusOk: "Kabul Edilebilir Okuma",
      statusWarn: "İnceleme Gerekli",
      statusInfo: "İşaretler Bulundu",
      analyzeNow: "Stüdyoda Aç",
      studioTitle: "Hiyeroglif Çeviri Stüdyosu",
      studioSub:
        "Algılanan işaretleri, okuma yönünü ve fonetik çeviriyi inceleyin.",
      selectInscription: "Yazıt Seçin",
      readingDir: "Okuma Yönü",
      dirRtl: "Sağdan Sola",
      dirLtr: "Soldan Sağa",
      dirVert: "Dikey Sütun",
      translateNowBtn: "Yazıtı Çevir",
      translatingBtn: "Yazıt analiz ediliyor...",
      demoModeBadge: "Demo Önizleme Modu (Sunucu çevrimdışı)",
      detectedSigns: "Algılanan İşaretler",
      phoneticVal: "Fonetik Değer",
      gardinerCode: "Gardiner Kodu",
      meaning: "Anlam",
      researcherNotes: "Araştırmacı Notları",
      saveNotes: "Notları Kaydet",
      savedNoteBadge: "Çalışma alanınıza kaydedildi",
      fullTranslationHeading: "Yazıtın Tam Çevirisi",
      transliterationLabel: "Tam Transliterasyon",
      literalMeaningLabel: "Genel Anlam",
      signBreakdownHeading: "Seçili İşaret Detayları",
      historyTitle: "Çevrilen Görseller Arşivi",
      historySub: "Stüdyoda çevirdiğiniz tüm yazıtların otomatik kaydı.",
      historyEmpty:
        "Henüz çevrilmiş görsel yok. Stüdyoya bir yazıt yükleyin ve Çevir'e basın.",
      deleteItem: "Sil",
      libraryTitle: "Kayıtlı İşaret Kütüphanem",
      librarySub: "Çalışma alanınızda saklanan hiyeroglifler ve yazıtlar.",
      filterAll: "Tümü",
      filterSacred: "Kutsal Semboller",
      filterNature: "Doğa ve Gökyüzü",
      filterFauna: "Kuşlar ve Fauna",
      explorerTitle: "Gardiner İşaret Gezgini",
      explorerSub:
        "Hiyeroglif sınıflandırmalarına göz atın ve kütüphaneye kaydedin.",
      explorerSearchPh: "Gardiner kodu veya anlam ile ara...",
      saveToLib: "Kütüphaneye Kaydet",
      savedInLib: "Kaydedildi",
      projectsTitle: "Araştırma Projeleri",
      projectsSub: "Arkeolojik saha taramalarını ve yazıt setlerini yönetin.",
      newProject: "Yeni Proje",
      projectNameLabel: "Proje Adı",
      projectSiteLabel: "Arkeolojik Alan",
      createBtn: "Proje Oluştur",
      helpTitle: "Yardım ve Saha Rehberi",
      helpSub: "Saha fotoğrafçılığı kuralları, Gardiner dizini ve güvenlik.",
      noResults: "Eşleşen sonuç bulunamadı.",
      invalidFileType: "Desteklenmeyen dosya türü. Yalnızca JPG, PNG ve WEBP.",
      invalidFileSize: "Dosya boyutu 10 MB sınırını aşıyor.",
      storageError:
        "Tarayıcı depolamasına kaydedilemedi (gizlilik veya alan sınırını kontrol edin).",
      uploadReadyToast:
        "Görsel yüklendi — analiz ve kayıt için Yazıtı Çevir'e tıklayın.",
      translatedSavedToast: "Çevrildi ve Çeviri Geçmişine kaydedildi.",
      translatedDemoToast: "Demo önizlemesi Çeviri Geçmişine kaydedildi.",
      notifEmpty: "Tüm bildirimler okundu.",
      notif1: "Kireçtaşı yazıt analizi tamamlandı (%94 güven).",
      notif2: "Tapınak duvarı detayında 2 işaret incelemeye alındı.",
      markRead: "Tümünü okundu say",
      themeHeading: "Tema",
      themeLight: "Açık",
      themeDark: "Koyu",
      primaryColorHeading: "Ana Renk",
      fontHeading: "Yazı Tipi",
      footerWorkspaceTitle: "Çalışma Alanı",
      footerResearchTitle: "Araştırma ve Projeler",
      footerResourcesTitle: "Kaynaklar ve Destek",
      footerGardinerLink: "Gardiner Dizini",
      footerSavedGlyphsLink: "Onaylı Glifler",
      footerPrivacyLink: "Analiz Gizliliği",
      footerFieldTipsLink: "Saha Standartları",
      footerTagline: "Yapay Zekâ Hiyeroglif Okuma",
      footerRights: "© 2026 HORUS GÖZÜ (HORUS EYE) — Tüm hakları saklıdır.",
      kingsSectionTitle: "Mısır’ın Büyük Firavunları",
      kingsSectionSub:
        "Antik Mısır’ın önde gelen hükümdarları ve mirası.",
      kingEraLabel: "Hanedan / Dönem",
      kingCartoucheLabel: "Kraliyet Kartuşu",
      kingAchievementsLabel: "Tarihi Gelişmeler",
      readKingBio: "Detaylar ve Kartuş",
      renderErrorTitle: "Sayfa görüntülenirken beklenmeyen bir hata oluştu",
      ariaOpenSidebar: "Yan menüyü aç",
      ariaChooseLang: "Dil seçin",
      ariaNotifications: "Bildirimler",
      ariaPrimaryNav: "Ana çalışma alanı gezintisi",
      ariaMainSections: "Ana bölümler",
      navNameWriter: "Adını Hiyeroglifle Yaz",
      nameWriterTitle: "Adını Hiyeroglifle Yaz",
      nameWriterSub: "Adını kraliyet kartuşu içinde Mısır hiyerogliflerine dönüştür.",
      nameInputLabel: "Adınızı girin (Arapça veya İngilizce)",
      nameInputPh: "Örn: Mahmoud veya محمود",
      cartoucheStyleLabel: "Kraliyet Kartuşu içinde göster",
      copyGlyphsBtn: "Hiyeroglifleri Kopyala",
      copiedGlyphsToast: "Hiyeroglif isim kopyalandı!",
      nameWriterNote: "Tek sesli fonetik hiyeroglif işaretlerine dayanır.",
    },
  };

  /* =========================================================
     4. APPLICATION DATA & IMMUTABLE-STYLE STATE
     ========================================================= */
  const INSCRIPTIONS = [
    {
      id: "ins-1",
      img: "../img2/inscription-1.jpg",
      statusType: "ok",
      isDemo: false,
      date: {
        ar: "15 يونيو 2026",
        en: "June 15, 2026",
        es: "15 jun 2026",
        fr: "15 juin 2026",
        tr: "15 Haz 2026",
      },
      title: {
        ar: "نقش من الحجر الجيري",
        en: "Limestone Temple Relief",
        es: "Relieve en piedra caliza",
        fr: "Relief en calcaire",
        tr: "Kireçtaşı Kabartma",
      },
      translation: {
        ar: "الحياة مثل الشمس (رع) لحورس — صيغة بركة ملكية للحماية والخلود.",
        en: "Life like Ra (the Sun) for Horus — a royal blessing formula for protection and eternity.",
        es: "Vida como Ra (el Sol) para Horus — fórmula real de bendición y eternidad.",
        fr: "Vie comme Rê (le Soleil) pour Horus — formule royale de bénédiction et d’éternité.",
        tr: "Horus için Ra (Güneş) gibi yaşam — koruma ve sonsuzluk için kraliyet kutsama formülü.",
      },
      signs: [
        {
          char: "𓋹",
          code: "S34",
          phonetic: "ꜥnḫ",
          meaning: {
            ar: "الحياة",
            en: "Life (Ankh)",
            es: "Vida (Anj)",
            fr: "Vie (Ânkh)",
            tr: "Yaşam (Ankh)",
          },
        },
        {
          char: "𓇳",
          code: "N5",
          phonetic: "rꜥ",
          meaning: {
            ar: "الشمس / رع",
            en: "Sun / Ra",
            es: "Sol / Ra",
            fr: "Soleil / Rê",
            tr: "Güneş / Ra",
          },
        },
        {
          char: "𓅃",
          code: "G5",
          phonetic: "ḥr",
          meaning: {
            ar: "حورس",
            en: "Horus",
            es: "Horus",
            fr: "Horus",
            tr: "Horus",
          },
        },
        {
          char: "𓏏",
          code: "X1",
          phonetic: "t",
          meaning: {
            ar: "محدد التأنيث",
            en: "Feminine ending",
            es: "Terminación femenina",
            fr: "Terminaison féminine",
            tr: "Dişil ek",
          },
        },
      ],
      notes: "",
    },
    {
      id: "ins-2",
      img: "../img2/inscription-2.jpg",
      statusType: "warn",
      isDemo: false,
      date: {
        ar: "14 يونيو 2026",
        en: "June 14, 2026",
        es: "14 jun 2026",
        fr: "14 juin 2026",
        tr: "14 Haz 2026",
      },
      title: {
        ar: "تفاصيل من جدار معبد",
        en: "Temple Wall Detail",
        es: "Detalle de muro del templo",
        fr: "Détail du mur du temple",
        tr: "Tapınak Duvarı Detayı",
      },
      translation: {
        ar: "عين حورس المقدسة تمنح القرابين والصفاء لصاحب النقش.",
        en: "The sacred Eye of Horus grants offerings and purification to the bearer.",
        es: "El sagrado Ojo de Horus otorga ofrendas y purificación al portador.",
        fr: "L’Œil sacré d’Horus accorde offrandes et purification au porteur.",
        tr: "Kutsal Horus Gözü, sahibine sunular ve arınma bahşeder.",
      },
      signs: [
        {
          char: "𓂀",
          code: "D4",
          phonetic: "jr.t",
          meaning: {
            ar: "عين حورس",
            en: "Eye of Horus",
            es: "Ojo de Horus",
            fr: "Œil d’Horus",
            tr: "Horus’un Gözü",
          },
        },
        {
          char: "𓈖",
          code: "N35",
          phonetic: "n",
          meaning: {
            ar: "الماء / حرف الجر",
            en: "Water / Preposition",
            es: "Agua / Preposición",
            fr: "Eau / Préposition",
            tr: "Su / Edat",
          },
        },
        {
          char: "𓀀",
          code: "A1",
          phonetic: "s",
          meaning: {
            ar: "رجل / محدد شخص",
            en: "Man / Person",
            es: "Hombre / Persona",
            fr: "Homme / Personne",
            tr: "Adam / Kişi",
          },
        },
      ],
      notes: "",
    },
    {
      id: "ins-3",
      img: "../img2/inscription-3.jpg",
      statusType: "info",
      isDemo: false,
      date: {
        ar: "12 يونيو 2026",
        en: "June 12, 2026",
        es: "12 jun 2026",
        fr: "12 juin 2026",
        tr: "12 Haz 2026",
      },
      title: {
        ar: "نقوش على عمود حجري",
        en: "Stone Column Inscriptions",
        es: "Inscripciones en columna",
        fr: "Inscriptions sur colonne",
        tr: "Taş Sütun Yazıtları",
      },
      translation: {
        ar: "في التجدد الدائم (خِبري) تكمن الحياة الأبدية.",
        en: "In eternal transformation (Khepri) resides everlasting life.",
        es: "En la transformación eterna (Jepri) reside la vida perpetua.",
        fr: "Dans la transformation éternelle (Khépri) réside la vie perpétuelle.",
        tr: "Sonsuz dönüşümde (Khepri) ebedi yaşam saklıdır.",
      },
      signs: [
        {
          char: "𓅓",
          code: "G17",
          phonetic: "m",
          meaning: {
            ar: "البومة / في",
            en: "Owl / In",
            es: "Búho / En",
            fr: "Hibou / Dans",
            tr: "Baykuş / İçinde",
          },
        },
        {
          char: "𓆣",
          code: "L1",
          phonetic: "ḫpr",
          meaning: {
            ar: "الجعران / التحول",
            en: "Scarab / Become",
            es: "Escarabajo / Llegar a ser",
            fr: "Scarabée / Devenir",
            tr: "Bokböceği / Oluş",
          },
        },
        {
          char: "𓋹",
          code: "S34",
          phonetic: "ꜥnḫ",
          meaning: {
            ar: "الحياة",
            en: "Life",
            es: "Vida",
            fr: "Vie",
            tr: "Yaşam",
          },
        },
      ],
      notes: "",
    },
  ];

  const ALL_SIGNS = [
    {
      id: "g-1",
      char: "𓋹",
      code: "S34",
      cat: "sacred",
      phonetic: "ꜥnḫ",
      saved: true,
      savedDate: {
        ar: "حُفظت في 12 يونيو",
        en: "Saved June 12",
        es: "Guardado 12 jun",
        fr: "Enregistré 12 juin",
        tr: "12 Haz kaydedildi",
      },
      name: {
        ar: "الحياة",
        en: "Life (Ankh)",
        es: "Vida",
        fr: "Vie",
        tr: "Yaşam",
      },
    },
    {
      id: "g-2",
      char: "𓇳",
      code: "N5",
      cat: "nature",
      phonetic: "rꜥ",
      saved: true,
      savedDate: {
        ar: "حُفظت في 10 يونيو",
        en: "Saved June 10",
        es: "Guardado 10 jun",
        fr: "Enregistré 10 juin",
        tr: "10 Haz kaydedildi",
      },
      name: {
        ar: "الشمس",
        en: "Sun",
        es: "Sol",
        fr: "Soleil",
        tr: "Güneş",
      },
    },
    {
      id: "g-3",
      char: "𓈖",
      code: "N35",
      cat: "nature",
      phonetic: "n",
      saved: true,
      savedDate: {
        ar: "حُفظت في 8 يونيو",
        en: "Saved June 8",
        es: "Guardado 8 jun",
        fr: "Enregistré 8 juin",
        tr: "8 Haz kaydedildi",
      },
      name: {
        ar: "الماء",
        en: "Water",
        es: "Agua",
        fr: "Eau",
        tr: "Su",
      },
    },
    {
      id: "g-4",
      char: "𓂀",
      code: "D4",
      cat: "sacred",
      phonetic: "jr.t",
      saved: true,
      savedDate: {
        ar: "حُفظت في 7 يونيو",
        en: "Saved June 7",
        es: "Guardado 7 jun",
        fr: "Enregistré 7 juin",
        tr: "7 Haz kaydedildi",
      },
      name: {
        ar: "عين حورس",
        en: "Eye of Horus",
        es: "Ojo de Horus",
        fr: "Œil d’Horus",
        tr: "Horus Gözü",
      },
    },
    {
      id: "g-5",
      char: "𓅓",
      code: "G17",
      cat: "fauna",
      phonetic: "m",
      saved: true,
      savedDate: {
        ar: "حُفظت في 6 يونيو",
        en: "Saved June 6",
        es: "Guardado 6 jun",
        fr: "Enregistré 6 juin",
        tr: "6 Haz kaydedildi",
      },
      name: {
        ar: "البومة",
        en: "Owl",
        es: "Búho",
        fr: "Hibou",
        tr: "Baykuş",
      },
    },
    {
      id: "g-6",
      char: "𓆣",
      code: "L1",
      cat: "fauna",
      phonetic: "ḫpr",
      saved: true,
      savedDate: {
        ar: "حُفظت في 5 يونيو",
        en: "Saved June 5",
        es: "Guardado 5 jun",
        fr: "Enregistré 5 juin",
        tr: "5 Haz kaydedildi",
      },
      name: {
        ar: "خفري / الجعران",
        en: "Scarab",
        es: "Escarabajo",
        fr: "Scarabée",
        tr: "Skarab",
      },
    },
    {
      id: "g-7",
      char: "𓆄",
      code: "H6",
      cat: "sacred",
      phonetic: "mꜣꜥt",
      saved: true,
      savedDate: {
        ar: "حُفظت في 4 يونيو",
        en: "Saved June 4",
        es: "Guardado 4 jun",
        fr: "Enregistré 4 juin",
        tr: "4 Haz kaydedildi",
      },
      name: {
        ar: "ريشة ماعت",
        en: "Feather of Maat",
        es: "Pluma de Maat",
        fr: "Plume de Maât",
        tr: "Maat Tüyü",
      },
    },
    {
      id: "g-8",
      char: "𓊽",
      code: "R11",
      cat: "sacred",
      phonetic: "ḏd",
      saved: true,
      savedDate: {
        ar: "حُفظت في 3 يونيو",
        en: "Saved June 3",
        es: "Guardado 3 jun",
        fr: "Enregistré 3 juin",
        tr: "3 Haz kaydedildi",
      },
      name: {
        ar: "عمود الجد",
        en: "Djed Pillar",
        es: "Pilar Dyed",
        fr: "Pilier Djed",
        tr: "Djed Sütunu",
      },
    },
    {
      id: "g-9",
      char: "𓌀",
      code: "S40",
      cat: "sacred",
      phonetic: "wꜣs",
      saved: true,
      savedDate: {
        ar: "حُفظت في 2 يونيو",
        en: "Saved June 2",
        es: "Guardado 2 jun",
        fr: "Enregistré 2 juin",
        tr: "2 Haz kaydedildi",
      },
      name: {
        ar: "صولجان واس",
        en: "Was Scepter",
        es: "Cetro Uas",
        fr: "Sceptre Ouas",
        tr: "Was Asası",
      },
    },
    {
      id: "g-10",
      char: "𓇋",
      code: "M17",
      cat: "nature",
      phonetic: "j",
      saved: true,
      savedDate: {
        ar: "حُفظت في 1 يونيو",
        en: "Saved June 1",
        es: "Guardado 1 jun",
        fr: "Enregistré 1 juin",
        tr: "1 Haz kaydedildi",
      },
      name: {
        ar: "القصب المزهر",
        en: "Flowering Reed",
        es: "Junco florido",
        fr: "Roseau fleuri",
        tr: "Kamış",
      },
    },
    {
      id: "g-11",
      char: "𓅃",
      code: "G5",
      cat: "fauna",
      phonetic: "ḥr",
      saved: true,
      savedDate: {
        ar: "حُفظت في 29 مايو",
        en: "Saved May 29",
        es: "Guardado 29 may",
        fr: "Enregistré 29 mai",
        tr: "29 May kaydedildi",
      },
      name: {
        ar: "الصقر حورس",
        en: "Falcon (Horus)",
        es: "Halcón (Horus)",
        fr: "Faucon (Horus)",
        tr: "Şahin (Horus)",
      },
    },
    {
      id: "g-12",
      char: "𓉐",
      code: "O1",
      cat: "nature",
      phonetic: "pr",
      saved: true,
      savedDate: {
        ar: "حُفظت في 27 مايو",
        en: "Saved May 27",
        es: "Guardado 27 may",
        fr: "Enregistré 27 mai",
        tr: "27 May kaydedildi",
      },
      name: {
        ar: "البيت / المعبد",
        en: "House / Estate",
        es: "Casa / Templo",
        fr: "Maison / Temple",
        tr: "Ev / Tapınak",
      },
    },
    {
      id: "g-13",
      char: "𓂋",
      code: "D21",
      cat: "sacred",
      phonetic: "r",
      saved: false,
      savedDate: {
        ar: "غير محفوظة",
        en: "Not saved",
        es: "Sin guardar",
        fr: "Non enregistré",
        tr: "Kaydedilmedi",
      },
      name: {
        ar: "الفم",
        en: "Mouth",
        es: "Boca",
        fr: "Bouche",
        tr: "Ağız",
      },
    },
    {
      id: "g-14",
      char: "𓃭",
      code: "E23",
      cat: "fauna",
      phonetic: "rw",
      saved: false,
      savedDate: {
        ar: "غير محفوظة",
        en: "Not saved",
        es: "Sin guardar",
        fr: "Non enregistré",
        tr: "Kaydedilmedi",
      },
      name: {
        ar: "الأسد الرابض",
        en: "Recumbent Lion",
        es: "León recostado",
        fr: "Lion couché",
        tr: "Yatan Aslan",
      },
    },
  ];

  const PROJECTS = [
    {
      id: "p-1",
      title: {
        ar: "مسح بهو الأعمدة بالكرنك",
        en: "Karnak Hypostyle Survey",
        es: "Estudio Hipóstila Karnak",
        fr: "Relevé Hypostyle Karnak",
        tr: "Karnak Hipostil Taraması",
      },
      site: {
        ar: "الأقصر، مصر",
        en: "Luxor, Egypt",
        es: "Lúxor, Egipto",
        fr: "Louxor, Égypte",
        tr: "Luksor, Mısır",
      },
      progress: 78,
      count: 42,
    },
    {
      id: "p-2",
      title: {
        ar: "دراسة نقوش معبد دندرة",
        en: "Dendera Temple Epigraphy",
        es: "Epigrafía de Dendera",
        fr: "Épigraphie de Dendérah",
        tr: "Dendera Tapınağı Epigrafisi",
      },
      site: {
        ar: "قنا، مصر",
        en: "Qena, Egypt",
        es: "Qena, Egipto",
        fr: "Qena, Égypte",
        tr: "Kena, Mısır",
      },
      progress: 54,
      count: 29,
    },
    {
      id: "p-3",
      title: {
        ar: "نقوش الحجر الجيري بأبيدوس",
        en: "Abydos Limestone Reliefs",
        es: "Relieves calizos de Abidos",
        fr: "Reliefs calcaires d’Abydos",
        tr: "Abydos Kireçtaşı Kabartmaları",
      },
      site: {
        ar: "سوهاج، مصر",
        en: "Sohag, Egypt",
        es: "Sohag, Egipto",
        fr: "Sohag, Égypte",
        tr: "Sohac, Mısır",
      },
      progress: 91,
      count: 64,
    },
  ];

  const PHARAOHS = [
    {
      id: "king-khufu",
      img: "../img2/khufu.jpg",
      cartouche: "𓐍𓅱𓆑𓅱",
      name: {
        ar: "الملك خوفو",
        en: "King Khufu",
        es: "Rey Keops",
        fr: "Pharaon Khéops",
        tr: "Kral Khufu",
      },
      era: {
        ar: "الأسرة الرابعة · الدولة القديمة",
        en: "4th Dynasty · Old Kingdom",
        es: "Dinastía IV · Imperio Antiguo",
        fr: "IVe dynastie · Ancien Empire",
        tr: "4. Hanedan · Eski Krallık",
      },
      news: {
        ar: "صاحب الهرم الأكبر بالجيزة، إحدى عجائب الدنيا السبع القديمة، ومُنظّم حملات التعدين في سيناء.",
        en: "Builder of the Great Pyramid of Giza, one of the Seven Wonders of the Ancient World.",
        es: "Constructor de la Gran Pirámide de Guiza, maravilla del mundo antiguo.",
        fr: "Bâtisseur de la Grande Pyramide de Gizeh, merveille du monde antique.",
        tr: "Antik Dünyanın Yedi Harikasından biri olan Büyük Giza Piramidi’nin kurucusu.",
      },
      details: {
        ar: "حكم مصر في عصر الدولة القديمة وشهد عهده نهضة هندسية وإدارية غير مسبوقة تمثلت في تشييد هرمه الأكبر بارتفاع 146 متراً واكتشاف مراكب الشمس بجواره.",
        en: "Ruled during the Old Kingdom, achieving unmatched architectural precision with the 146-meter Great Pyramid and solar barques.",
        es: "Gobernó en el Imperio Antiguo logrando una precisión arquitectónica única con la Gran Pirámide de 146 metros.",
        fr: "Il régna durant l’Ancien Empire et réalisa la Grande Pyramide de 146 mètres ainsi que les barques solaires.",
        tr: "Eski Krallık döneminde hüküm sürdü; 146 metrelik Büyük Piramit ve güneş tekneleriyle benzersiz bir mimari başarıya imza attı.",
      },
    },
    {
      id: "king-hatshepsut",
      img: "../img2/hatshepsut.jpg",
      cartouche: "𓇋𓏠𓈖𓎹𓏏𓄂𓏏𓀻𓋴𓅱𓏏",
      name: {
        ar: "الملكة حتشبسوت",
        en: "Queen Hatshepsut",
        es: "Reina Hatshepsut",
        fr: "Reine Hatchepsout",
        tr: "Kraliçe Hatşepsut",
      },
      era: {
        ar: "الأسرة الثامنة عشرة · الدولة الحديثة",
        en: "18th Dynasty · New Kingdom",
        es: "Dinastía XVIII · Imperio Nuevo",
        fr: "XVIIIe dynastie · Nouvel Empire",
        tr: "18. Hanedan · Yeni Krallık",
      },
      news: {
        ar: "قادت البعثة البحرية الشهيرة إلى بلاد بونت وشيدت معبدها الجنائزي الفريد بالدير البحري.",
        en: "Led the famous maritime trade expedition to Punt and built her terraced temple at Deir el-Bahari.",
        es: "Dirigió la expedición comercial a Punt y construyó su templo en Deir el-Bahari.",
        fr: "Mena l’expédition commerciale vers Pount et érigea son temple à Deir el-Bahari.",
        tr: "Punt’a ünlü ticaret seferini düzenledi ve Deyrü’l-Bahri’deki tapınağını inşa ettirdi.",
      },
      details: {
        ar: "تُعد من أنجح حكام مصر؛ ازدهرت في عهدها التجارة والفنون، وسُجّلت أخبار رحلتها البحرية لبلاد بونت بنقوش دقيقة على جدران معبد الدير البحري بالأقصر.",
        en: "One of Egypt’s most successful rulers; her reign fostered peace, trade with Punt, and monumental architecture in Thebes.",
        es: "Una de las gobernantes más exitosas de Egipto; su reinado impulsó el comercio y la arquitectura monumental en Tebas.",
        fr: "L’une des souveraines les plus prospères d’Égypte, célèbre pour le commerce avec Pount et ses obélisques à Karnak.",
        tr: "Mısır’ın en başarılı hükümdarlarından biri; barış, Punt ticareti ve Teb’deki anıtsal mimariyle öne çıktı.",
      },
    },
    {
      id: "king-ramses",
      img: "../img2/ramses2.jpg",
      cartouche: "𓇳𓄊𓁧𓇳𓈖𓇋𓏠𓈖𓇳𓄟𓋴𓇓",
      name: {
        ar: "الملك رمسيس الثاني",
        en: "Ramesses II",
        es: "Ramsés II",
        fr: "Ramsès II",
        tr: "II. Ramses",
      },
      era: {
        ar: "الأسرة التاسعة عشرة · الدولة الحديثة",
        en: "19th Dynasty · New Kingdom",
        es: "Dinastía XIX · Imperio Nuevo",
        fr: "XIXe dynastie · Nouvel Empire",
        tr: "19. Hanedan · Yeni Krallık",
      },
      news: {
        ar: "صاحب معبدي أبو سمبل وأول معاهدة سلام موثقة في التاريخ بعد معركة قادش.",
        en: "Builder of Abu Simbel temples and signatory of history’s earliest recorded peace treaty.",
        es: "Constructor de Abu Simbel y firmante del primer tratado de paz de la historia.",
        fr: "Bâtisseur d’Abou Simbel et signataire du premier traité de paix de l’histoire.",
        tr: "Ebu Simbel tapınaklarının kurucusu ve tarihteki ilk yazılı barış antlaşmasının imzacısı.",
      },
      details: {
        ar: "حكم مصر لمدة 66 عاماً، وشيد أعظم الصروح المعمارية مثل معبدي أبو سمبل وصالة الأعمدة الكبرى بالكرنك، وتتعامد الشمس على وجه تمثاله مرتين سنوياً.",
        en: "Reigned for 66 years, erecting Abu Simbel where sunlight illuminates his inner sanctuary twice each year.",
        es: "Reinó 66 años y erigió Abu Simbel, donde el sol ilumina su santuario dos veces al año.",
        fr: "Il régna 66 ans et fit sculpter Abou Simbel, où le soleil éclaire le sanctuaire deux fois par an.",
        tr: "66 yıl hüküm sürdü ve güneşin yılda iki kez iç kutsal alanı aydınlattığı Ebu Simbel’i inşa ettirdi.",
      },
    },
    {
      id: "king-tut",
      img: "../img2/tutankhamun.jpg",
      cartouche: "𓇋𓏠𓈖𓏏𓅱𓏏𓋹𓋾𓉺𓇗",
      name: {
        ar: "الملك توت عنخ آمون",
        en: "Tutankhamun",
        es: "Tutankamón",
        fr: "Toutânkhamon",
        tr: "Tutankhamun",
      },
      era: {
        ar: "الأسرة الثامنة عشرة · الدولة الحديثة",
        en: "18th Dynasty · New Kingdom",
        es: "Dinastía XVIII · Imperio Nuevo",
        fr: "XVIIIe dynastie · Nouvel Empire",
        tr: "18. Hanedan · Yeni Krallık",
      },
      news: {
        ar: "صاحب المقبرة الملكية الكاملة في وادي الملوك وقناعه الذهبي الأيقوني.",
        en: "Famous for his intact royal tomb in the Valley of the Kings and iconic golden mask.",
        es: "Famoso por su tumba intacta en el Valle de los Reyes y su máscara de oro.",
        fr: "Célèbre pour son tombeau intact dans la Vallée des Rois et son masque d’or.",
        tr: "Krallar Vadisi’ndeki bozulmamış mezarı ve ikonik altın maskesiyle ünlüdür.",
      },
      details: {
        ar: "اعتلى العرش صغيراً وأعاد الاستقرار الديني والسياسي لطيبة، واكتُشفت مقبرته عام 1922 بكل كنوزها الذهبية الكاملة.",
        en: "Ascended the throne young, restored traditional worship in Thebes, and left over 5,000 artifacts discovered in 1922.",
        es: "Subió al trono joven, restauró el culto en Tebas y dejó más de 5.000 piezas descubiertas en 1922.",
        fr: "Monté jeune sur le trône, il restaura les cultes à Thèbes ; son trésor intact fut découvert en 1922.",
        tr: "Genç yaşta tahta çıktı, Teb’de geleneksel inancı yeniden tesis etti; mezarı 1922’de tüm hazineleriyle bulundu.",
      },
    },
  ];

const VALID_ROUTES = new Set([
  "overview",
  "royal-archives",
  "translation",
  "name-writer",
  "history",
  "library",
  "explorer",
  "projects",
  "help",
]);

  const state = {
    lang: "ar",
    route: "overview",
    user: null,
    activeInscriptionId: "ins-1",
    selectedSignIdx: 0,
    readingDir: "rtl",
    libraryFilter: "all",
    libraryQuery: "",
    explorerQuery: "",
    unreadNotifs: 2,
    isTranslating: false,
    lastFocusedElement: null,
    writerNameInput: "محمود",
    writerUseCartouche: true,
    writerMode: "phonetic",
    selectedHistoricalTermId: "eye",
    historicalDictionaryQuery: "",
    historicalDictionaryCategory: "all",
  };

  /* =========================================================
     5. TRANSLATION HELPERS & PERSISTENCE LAYER
     ========================================================= */
  function t(key) {
    return (I18N[state.lang] && I18N[state.lang][key]) || I18N.ar[key] || key;
  }

  /**
   * Unified localized field resolver with fallback chain (current -> en -> ar).
   */
  function L(obj) {
    if (!obj) return "";
    if (typeof obj === "string") return obj;
    return (obj[state.lang] ?? obj.en ?? obj.ar) || "";
  }

  function showToast(msg, isError = false) {
    const region = document.getElementById("toastRegion");
    if (!region) return;
    const el = document.createElement("div");
    el.className = "toast" + (isError ? " error" : "");
    el.textContent = msg;
    region.appendChild(el);
    setTimeout(() => el.remove(), 3600);
  }

  function loadSavedNotes() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.NOTES) || "{}");
      INSCRIPTIONS.forEach((ins) => {
        if (typeof saved[ins.id] === "string") ins.notes = saved[ins.id];
      });
    } catch (_) {}
  }

  function persistNote(insId, noteText) {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.NOTES) || "{}");
      saved[insId] = noteText;
      localStorage.setItem(STORAGE_KEYS.NOTES, JSON.stringify(saved));
      return true;
    } catch (_) {
      showToast(t("storageError"), true);
      return false;
    }
  }

  function loadSavedSignsState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SAVED_SIGNS);
      if (!raw) return;
      const savedIds = new Set(JSON.parse(raw));
      ALL_SIGNS.forEach((sign) => {
        sign.saved = savedIds.has(sign.id);
      });
    } catch (_) {}
  }

  function persistSavedSignsState() {
    try {
      const ids = ALL_SIGNS.filter((s) => s.saved).map((s) => s.id);
      localStorage.setItem(STORAGE_KEYS.SAVED_SIGNS, JSON.stringify(ids));
    } catch (_) {
      showToast(t("storageError"), true);
    }
  }

  function getHistoryMetadataList() {
    try {
      const raw = JSON.parse(
        localStorage.getItem(STORAGE_KEYS.HISTORY_META) || "[]",
      );
      if (!Array.isArray(raw)) return [];
      return raw.filter(isValidInscriptionRecord);
    } catch (_) {
      return [];
    }
  }

  function compressImageSource(imgSrc, maxWidth = 720, quality = 0.72) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => resolve(imgSrc);
      img.src = imgSrc;
    });
  }

  /**
   * Saves compressed image binary in IndexedDB and lightweight metadata in localStorage.
   */
  async function saveToTranslationHistory(insObj) {
    try {
      const compressedDataUrl = await compressImageSource(insObj.img);
      await ImageStoreDB.put(insObj.id, compressedDataUrl);

      const metaList = getHistoryMetadataList().filter(
        (item) => item.id !== insObj.id,
      );
      const metaRecord = {
        id: insObj.id,
        title: insObj.title,
        translation: insObj.translation,
        signs: insObj.signs,
        notes: insObj.notes || "",
        isDemo: Boolean(insObj.isDemo),
        fallbackImg: insObj.img.startsWith("blob:") ? "" : insObj.img,
        savedAt: new Date().toLocaleDateString(
          state.lang === "ar" ? "ar-EG" : "en-US",
          {
            year: "numeric",
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          },
        ),
      };

      metaList.unshift(metaRecord);
      const trimmed = metaList.slice(0, 30);
      localStorage.setItem(STORAGE_KEYS.HISTORY_META, JSON.stringify(trimmed));
      renderSidebarNav();
      return true;
    } catch (_) {
      showToast(t("storageError"), true);
      return false;
    }
  }

  function getSavedCount() {
    return ALL_SIGNS.filter((s) => s.saved).length;
  }

  /* =========================================================
     6. HEADER, SESSION CHECK & ACCESSIBLE ARIA SYNC
     ========================================================= */
  async function checkBackendSession() {
    try {
      const res = await fetch(`${API_BASE_URL}/api/me`, {
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.name) {
          state.user = { name: String(data.name) };
          renderAccountControl();
        }
      }
    } catch (_) {
      // Backend offline; keep guest mode without claiming active server session
    }
  }

  function syncLocalizedAriaLabels() {
    const mobileBtn = document.getElementById("mobileMenuBtn");
    if (mobileBtn) mobileBtn.setAttribute("aria-label", t("ariaOpenSidebar"));

    const langBtn = document.getElementById("langMenuBtn");
    if (langBtn) langBtn.setAttribute("aria-label", t("ariaChooseLang"));

    const notifBtn = document.getElementById("notifBtn");
    if (notifBtn) notifBtn.setAttribute("aria-label", t("ariaNotifications"));

    const sidebar = document.getElementById("appSidebar");
    if (sidebar) sidebar.setAttribute("aria-label", t("ariaPrimaryNav"));

    const nav = sidebar ? sidebar.querySelector("nav") : null;
    if (nav) nav.setAttribute("aria-label", t("ariaMainSections"));
  }

  function applyBrowserLanguage(lang) {
    if (!I18N[lang]) return;
    state.lang = lang;
    const cfg = I18N[lang];

    document.documentElement.lang = lang;
    document.documentElement.dir = cfg.dir;
    document.title = cfg.pageTitle;
    try {
      localStorage.setItem(STORAGE_KEYS.LANG, lang);
    } catch (_) {}

    const langLabel = document.getElementById("currentLangLabel");
    if (langLabel) langLabel.textContent = cfg.langLabel;

    const searchInput = document.getElementById("globalSearchInput");
    if (searchInput) searchInput.placeholder = cfg.searchPlaceholder;

    document.querySelectorAll("#langDropdown .dropdown-item").forEach((btn) => {
      const active = btn.dataset.lang === lang;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-checked", active ? "true" : "false");
    });

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      if (k) el.textContent = t(k);
    });

    syncLocalizedAriaLabels();
    renderAccountControl();
    renderSidebarNav();
    renderNotifications();
    renderCurrentRoute();
  }

  function renderAccountControl() {
    const container = document.getElementById("accountContainer");
    if (!container) return;

    if (!state.user) {
      container.innerHTML = `
        <button type="button" class="login-cta-btn" id="openAuthBtn">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>
          <span>${escapeHTML(t("loginBtn"))}</span>
        </button>
      `;
      document.getElementById("openAuthBtn").addEventListener("click", () => {
        window.location.href = "index_login.html";
      });
      return;
    }

    const initials = escapeHTML(state.user.name.trim().slice(0, 2).toUpperCase());
    container.innerHTML = `
      <button type="button" class="account-btn" id="accountMenuBtn" aria-haspopup="true" aria-expanded="false">
        <span class="avatar-circle">${initials}</span>
        <span>${escapeHTML(state.user.name)}</span>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
      </button>
      <div class="dropdown-panel" id="accountDropdown">
        <div style="padding:8px 10px;font-size:0.75rem;color:var(--gold);font-weight:700;border-bottom:1px solid var(--border-stone);margin-bottom:4px;">
          ${escapeHTML(t("sessionBadge"))}
        </div>
        <button type="button" class="dropdown-item" id="logoutActionBtn">
          <span>${escapeHTML(t("logoutBtn"))}</span>
        </button>
      </div>
    `;

    const menuBtn = document.getElementById("accountMenuBtn");
    const dd = document.getElementById("accountDropdown");
    menuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = dd.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
    });

    document
      .getElementById("logoutActionBtn")
      .addEventListener("click", async () => {
        try {
          await fetch(`${API_BASE_URL}/api/logout`, {
            method: "POST",
            credentials: "include",
          });
        } catch (_) {}
        state.user = null;
        renderAccountControl();
        renderCurrentRoute();
        showToast(t("logoutBtn"));
      });
  }

  function renderNotifications() {
    const dot = document.getElementById("notifDot");
    const dd = document.getElementById("notifDropdown");
    if (!dot || !dd) return;

    dot.style.display = state.unreadNotifs > 0 ? "block" : "none";
    if (state.unreadNotifs === 0) {
      dd.innerHTML = `<div style="padding:12px;font-size:0.84rem;color:var(--text-muted);text-align:center;">${escapeHTML(t("notifEmpty"))}</div>`;
      return;
    }

    dd.innerHTML = `
      <div style="padding:8px 10px;font-size:0.82rem;border-bottom:1px solid var(--border-stone);">${escapeHTML(t("notif1"))}</div>
      <div style="padding:8px 10px;font-size:0.82rem;border-bottom:1px solid var(--border-stone);">${escapeHTML(t("notif2"))}</div>
      <button type="button" class="dropdown-item" id="markNotifReadBtn" style="color:var(--gold);justify-content:center;">${escapeHTML(t("markRead"))}</button>
    `;
    document
      .getElementById("markNotifReadBtn")
      .addEventListener("click", () => {
        state.unreadNotifs = 0;
        renderNotifications();
      });
  }

  /* =========================================================
     7. SIDEBAR NAVIGATION
     ========================================================= */
  const NAV_ITEMS = [
    {
      id: "overview",
      key: "navOverview",
      icon: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
    },
    {
      id: "royal-archives",
      key: "navRoyalArchives",
      icon: '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/><path d="M8 9h.01M12 9h.01M16 9h.01"/>',
    },
    {
      id: "translation",
      key: "navTranslation",
      icon: '<path d="M5 8l6 6"/><path d="M4 14l6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="M22 22l-5-10-5 10"/><path d="M14 18h6"/>',
    },
    {
  id: "name-writer",
  key: "navNameWriter",
  icon: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    },
    {
      id: "history",
      key: "navHistory",
      badgeType: "history",
      icon: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    },
    {
      id: "library",
      key: "navLibrary",
      badgeType: "library",
      icon: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    },
    {
      id: "explorer",
      key: "navExplorer",
      icon: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
    },
    {
      id: "projects",
      key: "navProjects",
      icon: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    },
  ];

  function renderSidebarNav() {
    const list = document.getElementById("sidebarNav");
    if (!list) return;

    list.innerHTML = NAV_ITEMS.map((item) => {
      const isCurrent = state.route === item.id;
      let badgeHtml = "";
      if (item.badgeType === "library") {
        badgeHtml = `<span class="nav-badge">${getSavedCount()}</span>`;
      } else if (item.badgeType === "history") {
        badgeHtml = `<span class="nav-badge">${getHistoryMetadataList().length}</span>`;
      }

      return `
        <li>
          <button type="button" class="nav-btn" data-route="${item.id}" ${isCurrent ? 'aria-current="page"' : ""}>
            <span class="nav-btn-left">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${item.icon}</svg>
              <span>${escapeHTML(t(item.key))}</span>
            </span>
            ${badgeHtml}
          </button>
        </li>
      `;
    }).join("");

    const helpBtn = document.getElementById("helpNavBtn");
    if (helpBtn) {
      if (state.route === "help") {
        helpBtn.setAttribute("aria-current", "page");
      } else {
        helpBtn.removeAttribute("aria-current");
      }
    }
  }

  /* =========================================================
     8. HASH ROUTER & VIEW CONTROLLERS
     ========================================================= */
  const routeCleanupFns = [];

  function navigateTo(routeId, updateHash = true) {
    const targetRoute = VALID_ROUTES.has(routeId) ? routeId : "overview";
    cancelActiveRequests();

    while (routeCleanupFns.length) {
      const fn = routeCleanupFns.pop();
      try {
        fn();
      } catch (_) {}
    }

    state.route = targetRoute;
    if (updateHash && window.location.hash !== `#${targetRoute}`) {
      window.location.hash = targetRoute;
    }

    renderSidebarNav();

    const sidebar = document.getElementById("appSidebar");
    const mobileBtn = document.getElementById("mobileMenuBtn");
    const edgeToggleBtn = document.getElementById("sidebarCollapseBtn");
    if (sidebar && sidebar.classList.contains("open")) {
      sidebar.classList.remove("open");
      if (mobileBtn) mobileBtn.setAttribute("aria-expanded", "false");
      if (edgeToggleBtn && window.innerWidth <= 980) {
        edgeToggleBtn.setAttribute("aria-expanded", "false");
      }
    }

    renderCurrentRoute();
  }

  function renderCurrentRoute() {
    const main = document.getElementById("mainContent");
    if (!main) return;

    // Remove aria-live from main so screen readers do not re-announce the entire page on render
    main.removeAttribute("aria-live");

    try {
      switch (state.route) {
        case "name-writer":
        renderNameWriterPage(main);
        break;
        case "overview":
          renderOverviewPage(main);
          break;
        case "royal-archives":
          renderRoyalArchivesPage(main);
          break;
        case "translation":
          renderTranslationPage(main);
          break;
        case "history":
          renderHistoryPage(main);
          break;
        case "library":
          renderLibraryPage(main);
          break;
        case "explorer":
          renderExplorerPage(main);
          break;
        case "projects":
          renderProjectsPage(main);
          break;
        case "help":
          renderHelpPage(main);
          break;
        default:
          renderOverviewPage(main);
      }
    } catch (err) {
      main.innerHTML = `
        <div class="card" role="alert" style="border-color:#c96d54;">
          <h2 class="section-heading">${escapeHTML(t("renderErrorTitle"))}</h2>
          <p style="color:var(--text-muted);">${escapeHTML(err.message || "")}</p>
          <button type="button" class="btn-primary" data-route-jump="overview">${escapeHTML(t("navOverview"))}</button>
        </div>
      `;
    }
  }

  /* ----- ROYAL ARCHIVES / DIWAN AL-ARSH ----- */
  function renderRoyalArchivesPage(main) {
    const language = state.lang || "ar";
    const copy = {
      ar: {
        eyebrow: "HORUS EYE · THE ROYAL ARCHIVES", title: "ديوان العرش",
        subtitle: "سجلّ ملوك مصر وأسرها وآثارها عبر العصور",
        intro: "رحلة عبر آلاف السنين؛ نتتبع فيها تاريخ الحكم في مصر القديمة، من بدايات الملكية إلى نهاية العصر البطلمي، من خلال العصور والأسر والملوك وآثارهم.",
        explore: "تصفّح التاريخ الملكي", exploreSub: "اختر عصرًا تاريخيًا لتبدأ رحلة الاستكشاف", search: "البحث في السجل الملكي",
        searchHint: "سيُتاح البحث بعد إضافة بيانات العصور والملوك", featuredTitle: "ملوك صنعوا تاريخ مصر", featuredSub: "وجوه بارزة من عصور مختلفة؛ اضغط على أي ملك لعرض نبذة عنه.", featuredLink: "اكتشف سيرة الملك", routeTitle: "رحلة الاستكشاف",
        routeText: "العصر التاريخي", dynasty: "الأسرة", king: "الملك", soon: "تُضاف التفاصيل في المرحلة التالية",
        eras: [
          ["العصر العتيق", "نحو 3100–2686 ق.م", "بدايات توحيد البلاد وتأسيس الحكم الملكي", "الأُسرتان الأولى والثانية", "𓆣"],
          ["الدولة القديمة", "نحو 2686–2181 ق.م", "عصر بناء الأهرامات وترسيخ سلطة الملك", "الأسرات 3–6", "𓉐"],
          ["عصر الانتقال الأول", "نحو 2181–2055 ق.م", "مرحلة تحولات سياسية ومراكز حكم متعددة", "الأسرات 7–11", "𓇋"],
          ["الدولة الوسطى", "نحو 2055–1650 ق.م", "نهضة الحكم والإدارة والأدب والعمارة", "الأسرات 11–13", "𓂋"],
          ["عصر الانتقال الثاني", "نحو 1650–1550 ق.م", "عصر تعدد القوى وصعود حكام طيبة", "الأسرات 13–17", "𓊹"],
          ["الدولة الحديثة", "نحو 1550–1069 ق.م", "اتساع النفوذ المصري وازدهار المعابد والفنون", "الأسرات 18–20", "𓇳"],
          ["عصر الانتقال الثالث", "نحو 1069–664 ق.م", "تعدد مراكز السلطة وتغيرات الأسر الحاكمة", "الأسرات 21–25", "𓆑"],
          ["العصر المتأخر", "نحو 664–332 ق.م", "تجدد الحكم المصري وتفاعله مع قوى المنطقة", "الأسرات 26–31", "𓋹"],
          ["العصر البطلمي", "332–30 ق.م", "العصر البطلمي ومزج التقاليد المصرية والهلنستية", "حكم البطالمة", "𓆙"],
        ]
      },
      en: {
        eyebrow: "HORUS EYE · THE ROYAL ARCHIVES", title: "The Royal Archives",
        subtitle: "A record of Egypt’s kings, dynasties, and monuments across the ages",
        intro: "Travel through thousands of years of Egyptian kingship, from the earliest royal beginnings to the end of the Ptolemaic era, through periods, dynasties, rulers, and their monuments.",
        explore: "Explore Royal History", exploreSub: "Choose a historical period to begin exploring", search: "Search the royal records",
        searchHint: "Search will be available once period and king records are added", featuredTitle: "Rulers Who Shaped Egypt", featuredSub: "Notable rulers from different eras. Select a king to explore a short biography.", featuredLink: "Explore the king’s story", routeTitle: "Your path of discovery",
        routeText: "Historical period", dynasty: "Dynasty", king: "King", soon: "Detailed records will be added in the next stage",
        eras: [
          ["Early Dynastic Period", "c. 3100–2686 BCE", "The beginnings of unification and royal rule", "Dynasties 1–2", "𓆣"],
          ["Old Kingdom", "c. 2686–2181 BCE", "The pyramid age and consolidation of kingship", "Dynasties 3–6", "𓉐"],
          ["First Intermediate Period", "c. 2181–2055 BCE", "Political change and multiple centers of power", "Dynasties 7–11", "𓇋"],
          ["Middle Kingdom", "c. 2055–1650 BCE", "A renewal of government, literature, and architecture", "Dynasties 11–13", "𓂋"],
          ["Second Intermediate Period", "c. 1650–1550 BCE", "Rival powers and the rise of Theban rulers", "Dynasties 13–17", "𓊹"],
          ["New Kingdom", "c. 1550–1069 BCE", "Egyptian expansion and monumental temple building", "Dynasties 18–20", "𓇳"],
          ["Third Intermediate Period", "c. 1069–664 BCE", "Shifting authority and changing royal houses", "Dynasties 21–25", "𓆑"],
          ["Late Period", "c. 664–332 BCE", "Renewed Egyptian rule and regional encounters", "Dynasties 26–31", "𓋹"],
          ["Ptolemaic Period", "332–30 BCE", "Ptolemaic rule and Egyptian-Hellenistic traditions", "The Ptolemaic dynasty", "𓆙"],
        ]
      }
    };
    const fallback = copy.en;
    const c = copy[language] || fallback;
    const isRTL = language === "ar";
    const featuredKingsHTML = PHARAOHS.map((king) => `
      <article class="royal-featured-king-card">
        <button type="button" class="royal-featured-king-button" data-open-king="${king.id}" aria-label="${escapeHTML(c.featuredLink)}: ${escapeHTML(L(king.name))}">
          <div class="royal-featured-king-image-wrap">
            <img src="${escapeHTML(king.img)}" alt="${escapeHTML(L(king.name))}" class="royal-featured-king-image" loading="lazy" decoding="async" />
          </div>
          <div class="royal-featured-king-body">
            <span class="royal-featured-king-era">${escapeHTML(L(king.era))}</span>
            <div class="royal-king-name-block">
              <h3>${escapeHTML(L(king.name))}</h3>
              <span class="royal-featured-cartouche royal-featured-cartouche-under-name" aria-label="${isRTL ? "الاسم الملكي بالهيروغليفية" : "Royal name in hieroglyphs"}" dir="ltr">${king.cartouche}</span>
            </div>
            <p>${escapeHTML(L(king.news))}</p>
            <span class="royal-featured-king-link">${escapeHTML(c.featuredLink)} <b aria-hidden="true">↗</b></span>
          </div>
        </button>
      </article>`).join("");

    const erasHTML = c.eras.map((era, index) => `
      <article class="royal-era-card" aria-label="${escapeHTML(era[0])}">
        <div class="royal-era-card-top"><span class="royal-era-number">${String(index + 1).padStart(2, "0")}</span><span class="royal-era-symbol" aria-hidden="true">${era[4]}</span></div>
        <h3>${escapeHTML(era[0])}</h3>
        <p class="royal-era-date">${escapeHTML(era[1])}</p>
        <p class="royal-era-description">${escapeHTML(era[2])}</p>
        <div class="royal-era-footer"><span>${escapeHTML(era[3])}</span><span class="royal-era-arrow" aria-hidden="true">↗</span></div>
      </article>`).join("");

    main.innerHTML = `
      <section class="royal-archives-page" aria-labelledby="royalArchivesHeading" dir="${isRTL ? "rtl" : "ltr"}">
        <div class="royal-archives-hero">
          <div class="royal-archives-emblem" aria-hidden="true">𓂀</div>
          <div class="royal-archives-copy">
            <p class="royal-archives-eyebrow">${c.eyebrow}</p>
            <h1 id="royalArchivesHeading">${c.title}</h1>
            <p class="royal-archives-subtitle">${c.subtitle}</p>
            <p class="royal-archives-intro">${c.intro}</p>
            <span class="royal-archives-status"><span class="royal-archives-status-dot" aria-hidden="true"></span>${c.soon}</span>
          </div>
          <div class="royal-archives-crown" aria-hidden="true">♛</div>
        </div>

        <section class="royal-featured-kings" aria-labelledby="royalFeaturedKingsHeading">
          <div class="royal-section-heading">
            <div><p class="royal-section-kicker">01 · THE RULERS</p><h2 id="royalFeaturedKingsHeading">${c.featuredTitle}</h2><p>${c.featuredSub}</p></div>
            <span class="royal-section-ornament" aria-hidden="true">𓋹</span>
          </div>
          <div class="royal-featured-kings-grid">${featuredKingsHTML}</div>
        </section>

        <section class="royal-archives-explorer" aria-labelledby="royalExplorerHeading">
          <div class="royal-section-heading">
            <div><p class="royal-section-kicker">02 · CHRONOLOGY</p><h2 id="royalExplorerHeading">${c.explore}</h2><p>${c.exploreSub}</p></div>
            <span class="royal-section-ornament" aria-hidden="true">𓆼</span>
          </div>
          <div class="royal-era-grid">${erasHTML}</div>
        </section>

        <section class="royal-search-preview" aria-label="${c.search}">
          <div class="royal-search-icon" aria-hidden="true">⌕</div>
          <div class="royal-search-copy"><h3>${c.search}</h3><p>${c.searchHint}</p></div>
          <span class="royal-coming-soon">${isRTL ? "قريبًا" : "Coming soon"}</span>
        </section>

        <section class="royal-discovery-path" aria-label="${c.routeTitle}">
          <div><p class="royal-section-kicker">03 · DISCOVERY PATH</p><h2>${c.routeTitle}</h2></div>
          <div class="royal-path-steps"><span><b>01</b>${c.routeText}</span><i aria-hidden="true">←</i><span><b>02</b>${c.dynasty}</span><i aria-hidden="true">←</i><span><b>03</b>${c.king}</span></div>
        </section>
        <p class="royal-history-note">${isRTL ? "ملاحظة تاريخية: التواريخ والتقسيمات تقريبية، وقد تختلف بعض حدود العصور والأسر وفقًا للمراجع والدراسات." : "Historical note: dates and period boundaries are approximate; scholarly sources may differ on some dynastic divisions."}</p>
      </section>
    `;
  }

  /* ----- VIEW 1: HORUS GATE / OVERVIEW ----- */
  function renderOverviewPage(main) {
    const isArabic = state.lang === "ar";
    const greeting = state.user
      ? `${t("welcomeBack")}، ${state.user.name}`
      : t("welcomeBack");

    const historyItems = getHistoryMetadataList();
    const savedSigns = ALL_SIGNS.filter((sign) => sign.saved);
    const recentItems = historyItems.length
      ? historyItems.slice(0, 3).map((item) => ({
          id: item.id,
          title: item.title,
          date: item.savedAt || "",
          img: item.fallbackImg || "../img2/inscription-1.jpg",
          isHistory: true,
          statusType: item.isDemo ? "info" : "ok",
        }))
      : INSCRIPTIONS.slice(0, 3).map((item) => ({
          ...item,
          isHistory: false,
        }));

    const statCards = [
      {
        icon: "𓏞",
        value: historyItems.length,
        label: isArabic ? "نقش محفوظ في الأرشيف" : "Archived readings",
        note: isArabic ? "من سجل ترجماتك" : "From your translation history",
      },
      {
        icon: "𓊹",
        value: savedSigns.length,
        label: isArabic ? "علامة محفوظة" : "Saved signs",
        note: isArabic ? "في مجموعتك البحثية" : "In your research collection",
      },
      {
        icon: "𓀀",
        value: PROJECTS.length,
        label: isArabic ? "مشروع بحثي" : "Research projects",
        note: isArabic ? "ضمن مساحة عملك" : "In your workspace",
      },
    ];

    const quickLinks = [
      {
        route: "translation",
        symbol: "𓇳",
        title: isArabic ? "استوديو الترجمة" : "Translation Studio",
        description: isArabic
          ? "ارفع صورة نقش وابدأ فحص العلامات وقراءتها."
          : "Upload an inscription and examine its signs.",
        action: isArabic ? "ابدأ القراءة" : "Start reading",
      },
      {
        route: "explorer",
        symbol: "𓊹",
        title: isArabic ? "قاموس الهيروغليفية" : "Hieroglyphic Dictionary",
        description: isArabic
          ? "استكشف العلامات ومعانيها ورموز غاردينر."
          : "Explore signs, meanings, and Gardiner codes.",
        action: isArabic ? "استكشف العلامات" : "Explore signs",
      },
      {
        route: "history",
        symbol: "𓏞",
        title: isArabic ? "دار البرديات" : "Papyrus Archive",
        description: isArabic
          ? "ارجع إلى الصور والقراءات التي حفظتها سابقاً."
          : "Return to your previous saved readings.",
        action: isArabic ? "افتح الأرشيف" : "Open archive",
      },
    ];

    const statusMap = {
      ok: ["status-ok", t("statusOk")],
      warn: ["status-warn", t("statusWarn")],
      info: ["status-info", t("statusInfo")],
    };

    main.innerHTML = `
      <div class="breadcrumb">
        <span>${escapeHTML(t("myResearch"))}</span>
        <span aria-hidden="true">/</span>
        <span>${isArabic ? "بوابة حورس" : "Horus Gate"}</span>
      </div>

      <section class="horus-welcome">
        <div class="horus-welcome-content">
          <span class="horus-eyebrow">${isArabic ? "مساحة المعرفة المصرية القديمة" : "ANCIENT EGYPTIAN KNOWLEDGE SPACE"}</span>
          <h1>${escapeHTML(greeting)}</h1>
          <p>${isArabic
            ? "كل نقش يحمل حكاية؛ ابدأ رحلتك في اكتشاف العلامات وفهم أسرار الكتابة المصرية القديمة."
            : "Every inscription holds a story. Begin exploring the signs and uncover the language of ancient Egypt."}</p>
          <button type="button" class="horus-welcome-btn" data-route-jump="translation">
            <span>${isArabic ? "ابدأ قراءة نقش جديد" : "Read a New Inscription"}</span>
            <span aria-hidden="true">${isArabic ? "←" : "→"}</span>
          </button>
        </div>
        <div class="horus-welcome-mark" aria-hidden="true">
          <span class="horus-sun-disc"></span>
          <span class="horus-eye-symbol">𓂀</span>
          <span class="horus-mark-caption">HORUS EYE</span>
        </div>
        <span class="horus-welcome-decoration" aria-hidden="true">𓆣</span>
      </section>

      <section class="horus-stats-grid" aria-label="${isArabic ? "ملخص مساحة العمل" : "Workspace summary"}">
        ${statCards.map((card) => `
          <article class="horus-stat-card">
            <span class="horus-stat-icon" aria-hidden="true">${card.icon}</span>
            <div class="horus-stat-copy">
              <strong>${card.value}</strong>
              <span>${escapeHTML(card.label)}</span>
              <small>${escapeHTML(card.note)}</small>
            </div>
          </article>
        `).join("")}
      </section>

      <section class="horus-quick-section">
        <div class="section-row">
          <div>
            <h2 class="section-heading" style="margin-bottom:2px;">${isArabic ? "ماذا تريد أن تكتشف اليوم؟" : "What would you like to explore today?"}</h2>
            <p class="horus-section-sub">${isArabic ? "انتقل مباشرة إلى أدواتك البحثية." : "Jump straight into your research tools."}</p>
          </div>
        </div>
        <div class="horus-quick-grid">
          ${quickLinks.map((item) => `
            <button type="button" class="horus-quick-card" data-route-jump="${item.route}">
              <span class="horus-quick-symbol" aria-hidden="true">${item.symbol}</span>
              <span class="horus-quick-title">${escapeHTML(item.title)}</span>
              <span class="horus-quick-description">${escapeHTML(item.description)}</span>
              <span class="horus-quick-action">${escapeHTML(item.action)} <span aria-hidden="true">‹</span></span>
            </button>
          `).join("")}
        </div>
      </section>

      <section class="horus-kings-section royal-home-kings" aria-labelledby="homeFeaturedKingsHeading">
        <div class="section-row royal-home-kings-heading">
          <div>
            <span class="royal-home-kings-eyebrow">${isArabic ? "وجوه من ذاكرة مصر" : "FACES FROM EGYPT’S MEMORY"}</span>
            <h2 class="section-heading" id="homeFeaturedKingsHeading" style="margin-bottom:2px;">${isArabic ? "ملوك صنعوا تاريخ مصر" : "Rulers Who Shaped Egypt"}</h2>
            <p class="horus-section-sub">${isArabic ? "تعرّف على حكام تركوا بصمتهم في تاريخ مصر القديمة." : "Meet rulers who left their mark on ancient Egyptian history."}</p>
          </div>
          <button type="button" class="royal-home-archive-link" data-route-jump="royal-archives">
            <span>${isArabic ? "اكتشف ديوان العرش" : "Explore the Royal Archives"}</span>
            <span aria-hidden="true">${isArabic ? "←" : "→"}</span>
          </button>
        </div>
        <div class="royal-featured-kings-grid royal-home-kings-grid">
          ${PHARAOHS.map((king) => `
            <article class="royal-featured-king-card">
              <button type="button" class="royal-featured-king-button" data-open-king="${king.id}" aria-label="${escapeHTML(isArabic ? "اكتشف سيرة" : "Explore the story of")}: ${escapeHTML(L(king.name))}">
                <div class="royal-featured-king-image-wrap">
                  <img src="${escapeHTML(king.img)}" alt="${escapeHTML(L(king.name))}" class="royal-featured-king-image" loading="lazy" decoding="async" />
                      </div>
                <div class="royal-featured-king-body">
                  <span class="royal-featured-king-era">${escapeHTML(L(king.era))}</span>
                  <div class="royal-king-name-row">
              <h3>${escapeHTML(L(king.name))}</h3>
              <span class="royal-featured-cartouche" aria-label="${isArabic ? "الاسم الملكي بالهيروغليفية" : "Royal name in hieroglyphs"}">${king.cartouche}</span>
            </div>
                  <p>${escapeHTML(L(king.news))}</p>
                  <span class="royal-featured-king-link">${isArabic ? "اكتشف سيرة الملك" : "Explore the king’s story"} <b aria-hidden="true">↗</b></span>
                </div>
              </button>
            </article>
          `).join("")}
        </div>
      </section>

      <section class="horus-recent-section" aria-label="${escapeHTML(t("recentTranslations"))}">
        <div class="section-row">
          <div>
            <h2 class="section-heading" style="margin:0;">${isArabic ? "أحدث القراءات" : "Recent Readings"}</h2>
            <p class="horus-section-sub">${isArabic ? "تابع النقوش التي عملت عليها مؤخراً." : "Continue with inscriptions you worked on recently."}</p>
          </div>
          <button type="button" class="link-btn" data-route-jump="history">
            <span>${escapeHTML(t("viewAll"))}</span><span aria-hidden="true">›</span>
          </button>
        </div>
        ${recentItems.length ? `
          <div class="cards-grid-3">
            ${recentItems.map((ins) => {
              const [cls, lbl] = statusMap[ins.statusType] || statusMap.info;
              return `
                <button type="button" class="inscription-card" ${ins.isHistory
                  ? `data-reopen-id="${escapeHTML(ins.id)}"`
                  : `data-open-ins="${escapeHTML(ins.id)}"`}>
                  <img src="${escapeHTML(ins.img)}" alt="${escapeHTML(L(ins.title))}" class="inscription-img" loading="lazy" decoding="async" width="480" height="270" />
                  <div class="inscription-body">
                    <div>
                      <h3 class="inscription-title">${escapeHTML(L(ins.title))}</h3>
                      <div class="inscription-date">${escapeHTML(L(ins.date || ins.savedAt || ""))}</div>
                    </div>
                    <span class="status-pill ${cls}">${escapeHTML(lbl)}</span>
                  </div>
                </button>
              `;
            }).join("")}
          </div>
        ` : `
          <div class="horus-empty-state">
            <span aria-hidden="true">𓏞</span>
            <p>${isArabic ? "لا توجد قراءات محفوظة بعد. ابدأ بترجمة نقش جديد." : "No saved readings yet. Start by translating a new inscription."}</p>
            <button type="button" class="btn-primary" data-route-jump="translation">${escapeHTML(t("startReading"))}</button>
          </div>
        `}
      </section>


    `;
  }

  /* ----- FILE UPLOAD HANDLER (OBJECT URL + MEMORY CLEANUP) ----- */
  function handleFileUpload(file) {
    if (!ALLOWED_MIME.has(file.type)) {
      showToast(t("invalidFileType"), true);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      showToast(t("invalidFileSize"), true);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    allocatedObjectUrls.add(objectUrl);

    const newId = "ins-upload-" + Date.now();
    INSCRIPTIONS.unshift({
      id: newId,
      img: objectUrl,
      rawFile: file,
      statusType: "info",
      isDemo: true,
      date: {
        ar: "الآن",
        en: "Just now",
        es: "Ahora",
        fr: "À l’instant",
        tr: "Az önce",
      },
      title: {
        ar: file.name,
        en: file.name,
        es: file.name,
        fr: file.name,
        tr: file.name,
      },
      translation: {
        ar: "الحياة وعين حورس وحماية رع — صيغة بركة وحماية ملكية (معاينة تجريبية).",
        en: "Life, Eye of Horus, and Ra's protection — royal blessing formula (Demo preview).",
        es: "Vida, Ojo de Horus y protección de Ra — fórmula real de bendición (Demo).",
        fr: "Vie, Œil d’Horus et protection de Rê — formule royale de bénédiction (Démo).",
        tr: "Yaşam, Horus Gözü ve Ra'nın koruması — kraliyet kutsama formülü (Demo).",
      },
      signs: [
        {
          char: "𓋹",
          code: "S34",
          phonetic: "ꜥnḫ",
          meaning: {
            ar: "الحياة",
            en: "Life",
            es: "Vida",
            fr: "Vie",
            tr: "Yaşam",
          },
        },
        {
          char: "𓂀",
          code: "D4",
          phonetic: "jr.t",
          meaning: {
            ar: "عين حورس",
            en: "Eye of Horus",
            es: "Ojo de Horus",
            fr: "Œil d’Horus",
            tr: "Horus Gözü",
          },
        },
        {
          char: "𓇳",
          code: "N5",
          phonetic: "rꜥ",
          meaning: {
            ar: "الشمس / رع",
            en: "Sun / Ra",
            es: "Sol / Ra",
            fr: "Soleil / Rê",
            tr: "Güneş / Ra",
          },
        },
      ],
      notes: "",
    });

    state.activeInscriptionId = newId;
    state.selectedSignIdx = 0;
    renderTranslationPage(document.getElementById("mainContent"));
    showToast(t("uploadReadyToast"));
  }

  /* ----- VIEW 2: TRANSLATION STUDIO (WITH PARTIAL DOM UPDATES) ----- */
  function getActiveInscription() {
    return (
      INSCRIPTIONS.find((i) => i.id === state.activeInscriptionId) ||
      INSCRIPTIONS[0]
    );
  }

  /**
   * Partial DOM update for signs panel, reading direction layout, and sign breakdown
   * without destroying textarea input or scroll position.
   */
  function updateStudioSignsPartial() {
    const ins = getActiveInscription();
    if (!ins) return;

    const signsContainer = document.getElementById("studioSignsContainer");
    const breakdownCard = document.getElementById("signBreakdownCard");
    const translitEl = document.getElementById("studioFullTranslit");
    const meaningEl = document.getElementById("translationText");

    const activeSign = ins.signs[state.selectedSignIdx] || ins.signs[0];
    const fullTransliteration = ins.signs.map((s) => s.phonetic).join(" · ");

    if (signsContainer) {
      const flowDir =
        state.readingDir === "vertical"
          ? "column"
          : state.readingDir === "ltr"
            ? "row"
            : "row-reverse";
      signsContainer.style.flexDirection = flowDir;
      signsContainer.innerHTML = ins.signs
        .map(
          (s, idx) => `
        <button type="button" class="glyph-token ${idx === state.selectedSignIdx ? "active" : ""}" data-sign-idx="${idx}">
          <span class="glyph-token-char">${s.char}</span>
          <span class="glyph-token-code">${escapeHTML(s.code)}</span>
        </button>
      `,
        )
        .join("");
    }

    if (translitEl) translitEl.textContent = fullTransliteration;
    if (meaningEl) meaningEl.textContent = L(ins.translation);

    if (breakdownCard && activeSign) {
      const titleEl = breakdownCard.querySelector("[data-sign-title]");
      const codeEl = breakdownCard.querySelector("[data-sign-code]");
      const phonEl = breakdownCard.querySelector("[data-sign-phon]");
      if (titleEl) titleEl.textContent = L(activeSign.meaning);
      if (codeEl) codeEl.textContent = activeSign.code;
      if (phonEl) phonEl.textContent = activeSign.phonetic;
    }

    document.querySelectorAll("[data-rdir]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.rdir === state.readingDir);
    });
  }

  async function executeInscriptionTranslation() {
    if (state.isTranslating) return;
    const ins = getActiveInscription();
    if (!ins) return;

    const btn = document.getElementById("runTranslateBtn");
    const btnText = btn ? btn.querySelector("span") : null;
    state.isTranslating = true;
    if (btn) btn.disabled = true;
    if (btnText) btnText.textContent = t("translatingBtn");

    cancelActiveRequests();
    activeController = new AbortController();

    try {
      // Attempt real FastAPI backend call when available
      if (ins.rawFile) {
        const formData = new FormData();
        formData.append("file", ins.rawFile);
        formData.append("target_lang", state.lang);

        const res = await fetch(`${API_BASE_URL}/api/translate`, {
          method: "POST",
          body: formData,
          signal: activeController.signal,
        });

        if (res.ok) {
          const data = await res.json();
          if (data && data.translation) {
            ins.translation[state.lang] = String(data.translation);
            ins.isDemo = false;
            if (Array.isArray(data.signs) && data.signs.length) {
              ins.signs = data.signs;
              state.selectedSignIdx = 0;
            }
          }
        }
      }
    } catch (_) {
      // Backend unreachable -> continue cleanly in Demo preview mode
    } finally {
      state.isTranslating = false;
      if (btn) btn.disabled = false;
      if (btnText) btnText.textContent = t("translateNowBtn");
    }

    updateStudioSignsPartial();
    await saveToTranslationHistory(ins);

    const card = document.getElementById("fullTranslationCard");
    if (card) {
      card.style.transition = "transform 0.2s ease, box-shadow 0.2s ease";
      card.style.transform = "scale(1.015)";
      card.style.boxShadow = "0 10px 28px rgba(201, 166, 83, 0.28)";
      setTimeout(() => {
        card.style.transform = "scale(1)";
        card.style.boxShadow = "";
      }, 320);
    }

    showToast(
      ins.isDemo ? t("translatedDemoToast") : t("translatedSavedToast"),
    );
  }

  function renderTranslationPage(main) {
    loadSavedNotes();
    const ins = getActiveInscription();
    const activeSign = ins.signs[state.selectedSignIdx] || ins.signs[0];
    const fullTransliteration = ins.signs.map((s) => s.phonetic).join(" · ");
    const flowDir =
      state.readingDir === "vertical"
        ? "column"
        : state.readingDir === "ltr"
          ? "row"
          : "row-reverse";

    main.innerHTML = `
      <div class="breadcrumb"><span>${escapeHTML(t("myResearch"))}</span> / <span>${escapeHTML(t("navTranslation"))}</span></div>
      <header class="page-header">
        <div>
          <h1 class="page-title">${escapeHTML(t("studioTitle"))}</h1>
          <p class="page-subtitle">${escapeHTML(t("studioSub"))}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <select id="insSelector" class="inline-input" aria-label="${escapeHTML(t("selectInscription"))}">
            ${INSCRIPTIONS.map((item) => `<option value="${item.id}" ${item.id === ins.id ? "selected" : ""}>${escapeHTML(L(item.title))}</option>`).join("")}
          </select>
        </div>
      </header>

      <section class="card" style="margin-bottom: 20px;" aria-label="${escapeHTML(t("startReading"))}">
        <div class="dropzone" id="dropZone" style="padding: 18px 16px;">
          <div class="dropzone-icon" aria-hidden="true" style="margin-bottom: 6px;">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
          </div>
          <p class="dropzone-title">${escapeHTML(t("dragHere"))}</p>
          <p class="dropzone-sub" style="margin-bottom: 10px;">${escapeHTML(t("orChoose"))}</p>
          <button type="button" class="btn-primary" id="triggerFileBtn">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
            <span>${escapeHTML(t("chooseImg"))}</span>
          </button>
          <input type="file" id="inscriptionFileInput" accept="image/jpeg,image/png,image/webp" class="sr-only" />
          <p class="dropzone-constraints" style="margin-top: 8px;">${escapeHTML(t("uploadLimits"))} · ${escapeHTML(t("privacyLocal"))}</p>
        </div>
      </section>

      <div class="studio-grid">
        <section class="card">
          <img src="${ins.img}" alt="${escapeHTML(L(ins.title))}" class="inscription-img" style="border-radius:10px;margin-bottom:14px;" />
          
          <div class="toolbar-row" style="margin-bottom:12px;">
            <strong>${escapeHTML(t("readingDir"))}:</strong>
            <div class="filter-pills">
              <button type="button" class="filter-pill ${state.readingDir === "rtl" ? "active" : ""}" data-rdir="rtl">${escapeHTML(t("dirRtl"))}</button>
              <button type="button" class="filter-pill ${state.readingDir === "ltr" ? "active" : ""}" data-rdir="ltr">${escapeHTML(t("dirLtr"))}</button>
              <button type="button" class="filter-pill ${state.readingDir === "vertical" ? "active" : ""}" data-rdir="vertical">${escapeHTML(t("dirVert"))}</button>
            </div>
          </div>

          <div style="margin-bottom:16px;">
            <button type="button" class="btn-primary" id="runTranslateBtn" style="width:100%; padding:12px; font-size:0.96rem;">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M5 8l6 6"/><path d="M4 14l6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="M22 22l-5-10-5 10"/><path d="M14 18h6"/></svg>
              <span>${escapeHTML(t("translateNowBtn"))}</span>
            </button>
          </div>

          <p style="font-size:0.86rem;font-weight:700;margin:10px 0 8px;">${escapeHTML(t("detectedSigns"))}</p>
          <div id="studioSignsContainer" style="display:flex;gap:10px;flex-wrap:wrap;flex-direction:${flowDir};align-items:flex-start;">
            ${ins.signs
              .map(
                (s, idx) => `
              <button type="button" class="glyph-token ${idx === state.selectedSignIdx ? "active" : ""}" data-sign-idx="${idx}">
                <span class="glyph-token-char">${s.char}</span>
                <span class="glyph-token-code">${escapeHTML(s.code)}</span>
              </button>
            `,
              )
              .join("")}
          </div>
        </section>

        <div style="display:flex;flex-direction:column;gap:16px;">
          <section class="card" id="fullTranslationCard" style="border-inline-start: 4px solid var(--gold);" aria-label="${escapeHTML(t("fullTranslationHeading"))}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
              <h2 class="section-heading" style="color:var(--bg-primary);margin:0;">
                ${escapeHTML(t("fullTranslationHeading"))}
              </h2>
              ${ins.isDemo ? `<span class="status-pill status-warn">${escapeHTML(t("demoModeBadge"))}</span>` : ""}
            </div>
            <div style="margin-bottom:12px;">
              <div style="font-size:0.76rem;color:var(--text-muted);margin-bottom:4px;">${escapeHTML(t("transliterationLabel"))}</div>
              <div id="studioFullTranslit" style="font-family:monospace;font-size:1.05rem;font-weight:700;color:var(--gold);background:var(--bg-page);padding:8px 12px;border-radius:8px;border:1px solid var(--border-stone);">
                ${escapeHTML(fullTransliteration)}
              </div>
            </div>
            <div>
              <div style="font-size:0.76rem;color:var(--text-muted);margin-bottom:4px;">${escapeHTML(t("literalMeaningLabel"))}</div>
              <p id="translationText" style="margin:0;font-size:1.02rem;font-weight:700;line-height:1.75;color:var(--text-main);background:var(--bg-page);padding:12px 14px;border-radius:10px;border:1px solid var(--border-stone);">
                ${escapeHTML(L(ins.translation))}
              </p>
            </div>
          </section>

          <section class="card" id="signBreakdownCard">
            <div style="font-size:0.76rem;color:var(--text-muted);margin-bottom:2px;">${escapeHTML(t("signBreakdownHeading"))}</div>
            <h3 class="section-heading" data-sign-title>${escapeHTML(L(activeSign.meaning))}</h3>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px;">
              <div class="card-muted" style="padding:12px;">
                <div style="font-size:0.75rem;color:var(--text-muted);">${escapeHTML(t("gardinerCode"))}</div>
                <div style="font-weight:800;font-size:1.1rem;" data-sign-code>${escapeHTML(activeSign.code)}</div>
              </div>
              <div class="card-muted" style="padding:12px;">
                <div style="font-size:0.75rem;color:var(--text-muted);">${escapeHTML(t("phoneticVal"))}</div>
                <div style="font-weight:800;font-size:1.1rem;" data-sign-phon>${escapeHTML(activeSign.phonetic)}</div>
              </div>
            </div>

            <div class="form-group">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
                <label class="form-label" for="studioNotesInput" style="margin:0;">${escapeHTML(t("researcherNotes"))}</label>
                <span id="noteSavedBadge" class="status-pill status-ok" style="font-size:0.72rem; display:${ins.notes ? "inline-flex" : "none"};">✓ ${escapeHTML(t("savedNoteBadge"))}</span>
              </div>
              <textarea id="studioNotesInput" class="form-control" style="height:90px;padding:10px;resize:vertical;">${escapeHTML(ins.notes)}</textarea>
            </div>
            <button type="button" class="btn-primary" id="saveNotesBtn">${escapeHTML(t("saveNotes"))}</button>
          </section>
        </div>
      </div>
    `;

    const dropZone = document.getElementById("dropZone");
    const fileInput = document.getElementById("inscriptionFileInput");

    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.classList.add("dragover");
    });
    dropZone.addEventListener("dragleave", () =>
      dropZone.classList.remove("dragover"),
    );
    dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.classList.remove("dragover");
      if (e.dataTransfer && e.dataTransfer.files[0]) {
        handleFileUpload(e.dataTransfer.files[0]);
      }
    });
    fileInput.addEventListener("change", () => {
      if (fileInput.files && fileInput.files[0]) {
        handleFileUpload(fileInput.files[0]);
      }
    });

    document.getElementById("insSelector").addEventListener("change", (e) => {
      state.activeInscriptionId = e.target.value;
      state.selectedSignIdx = 0;
      renderTranslationPage(main);
    });
  }

  /* ----- VIEW 3: TRANSLATION HISTORY ARCHIVE (INDEXEDDB BACKED) ----- */
  async function renderHistoryPage(main) {
    const historyMeta = getHistoryMetadataList();

    main.innerHTML = `
      <div class="breadcrumb"><span>${escapeHTML(t("myResearch"))}</span> / <span>${escapeHTML(t("navHistory"))}</span></div>
      <header class="page-header">
        <div>
          <h1 class="page-title">${escapeHTML(t("historyTitle"))}</h1>
          <p class="page-subtitle">${escapeHTML(t("historySub"))}</p>
        </div>
        <button type="button" class="btn-primary" data-route-jump="translation">+ ${escapeHTML(t("startReading"))}</button>
      </header>

      ${
        historyMeta.length
          ? `<div class="cards-grid-3" id="historyCardsGrid">
              ${historyMeta
                .map(
                  (item) => `
                <article class="inscription-card" style="cursor:default;">
                  <img src="${escapeHTML(item.fallbackImg || "../img2/inscription-1.jpg")}" data-idb-img="${escapeHTML(item.id)}" alt="${escapeHTML(L(item.title))}" class="inscription-img" data-reopen-id="${escapeHTML(item.id)}" style="cursor:pointer;" />
                  <div class="inscription-body" style="flex-direction:column; align-items:stretch; gap:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                      <div>
                        <h3 class="inscription-title">${escapeHTML(L(item.title))}</h3>
                        <div class="inscription-date">${escapeHTML(item.savedAt || "")}</div>
                      </div>
                      <span class="status-pill status-ok">${item.signs.length}</span>
                    </div>
                    <p style="margin:0; font-size:0.84rem; color:var(--text-muted); line-height:1.5;">
                      ${escapeHTML(L(item.translation))}
                    </p>
                    <div style="display:flex; gap:8px; margin-top:4px;">
                      <button type="button" class="btn-primary" style="flex:1; padding:7px 10px; font-size:0.82rem;" data-reopen-id="${escapeHTML(item.id)}">
                        ${escapeHTML(t("analyzeNow"))}
                      </button>
                      <button type="button" class="btn-secondary" style="padding:7px 10px; font-size:0.82rem; color:#8c3d26;" data-delete-history="${escapeHTML(item.id)}">
                        ${escapeHTML(t("deleteItem"))}
                      </button>
                    </div>
                  </div>
                </article>
              `,
                )
                .join("")}
            </div>`
          : `<div class="card" style="text-align:center; padding:40px 20px;">
              <p style="color:var(--text-muted); margin-bottom:16px;">${escapeHTML(t("historyEmpty"))}</p>
              <button type="button" class="btn-primary" data-route-jump="translation">${escapeHTML(t("startReading"))}</button>
            </div>`
      }
    `;

    // Hydrate binary images asynchronously from IndexedDB
    for (const item of historyMeta) {
      try {
        const storedImg = await ImageStoreDB.get(item.id);
        if (storedImg) {
          const imgEl = main.querySelector(
            `img[data-idb-img="${CSS.escape(item.id)}"]`,
          );
          if (imgEl) imgEl.src = storedImg;
        }
      } catch (_) {}
    }
  }

  /* ----- VIEW 4: MY LIBRARY ----- */
  function renderLibraryGrid() {
    const grid = document.getElementById("libraryGrid");
    if (!grid) return;

    const saved = ALL_SIGNS.filter((s) => s.saved).filter((s) => {
      const catMatch =
        state.libraryFilter === "all" || s.cat === state.libraryFilter;
      const q = state.libraryQuery.trim().toLowerCase();
      const textMatch =
        !q ||
        s.code.toLowerCase().includes(q) ||
        L(s.name).toLowerCase().includes(q) ||
        s.phonetic.toLowerCase().includes(q);
      return catMatch && textMatch;
    });

    grid.innerHTML = saved.length
      ? saved
          .map(
            (s) => `
          <article class="sign-card">
            <div class="sign-card-top">
              <span class="glyph-box">${s.char}</span>
              <span class="code-tag">${escapeHTML(s.code)}</span>
            </div>
            <div>
              <h3 style="margin:0;font-size:1.02rem;">${escapeHTML(L(s.name))}</h3>
              <div style="font-size:0.8rem;color:var(--text-muted);">${escapeHTML(s.phonetic)} · ${escapeHTML(L(s.savedDate))}</div>
            </div>
            <button type="button" class="btn-secondary" data-open-sign="${s.id}">${escapeHTML(t("meaning"))}</button>
          </article>
        `,
          )
          .join("")
      : `<p style="color:var(--text-muted);">${escapeHTML(t("noResults"))}</p>`;
  }

  function renderLibraryPage(main) {
    main.innerHTML = `
      <div class="breadcrumb"><span>${escapeHTML(t("myResearch"))}</span> / <span>${escapeHTML(t("navLibrary"))}</span></div>
      <header class="page-header">
        <div>
          <h1 class="page-title">${escapeHTML(t("libraryTitle"))}</h1>
          <p class="page-subtitle">${escapeHTML(t("librarySub"))}</p>
        </div>
      </header>

      <div class="toolbar-row">
        <div class="filter-pills">
          ${["all", "sacred", "nature", "fauna"]
            .map(
              (cat) => `
            <button type="button" class="filter-pill ${state.libraryFilter === cat ? "active" : ""}" data-lib-cat="${cat}">
              ${escapeHTML(t(cat === "all" ? "filterAll" : cat === "sacred" ? "filterSacred" : cat === "nature" ? "filterNature" : "filterFauna"))}
            </button>
          `,
            )
            .join("")}
        </div>
        <input type="search" id="libSearchInput" class="inline-input" value="${escapeHTML(state.libraryQuery)}" placeholder="${escapeHTML(t("explorerSearchPh"))}" />
      </div>

      <div class="cards-grid-4" id="libraryGrid"></div>
    `;

    renderLibraryGrid();

    const debouncedLib = debounce((val) => {
      state.libraryQuery = val;
      renderLibraryGrid();
    }, 250);
    routeCleanupFns.push(() => debouncedLib.cancel());

    document
      .getElementById("libSearchInput")
      .addEventListener("input", (e) => debouncedLib(e.target.value));
  }

  /* ----- VIEW 5: SIGN EXPLORER (INSTANT LOCAL FILTER) ----- */
  function renderExplorerGrid() {
    const grid = document.getElementById("explorerGrid");
    if (!grid) return;

    const q = state.explorerQuery.trim().toLowerCase();
    const filtered = ALL_SIGNS.filter(
      (s) =>
        !q ||
        s.code.toLowerCase().includes(q) ||
        L(s.name).toLowerCase().includes(q) ||
        s.phonetic.toLowerCase().includes(q),
    );

    grid.innerHTML = filtered.length
      ? filtered
          .map(
            (s) => `
          <article class="sign-card">
            <div class="sign-card-top">
              <span class="glyph-box">${s.char}</span>
              <span class="code-tag">${escapeHTML(s.code)}</span>
            </div>
            <div>
              <h3 style="margin:0;font-size:1.02rem;">${escapeHTML(L(s.name))}</h3>
              <div style="font-size:0.8rem;color:var(--text-muted);">${escapeHTML(t("phoneticVal"))}: ${escapeHTML(s.phonetic)}</div>
            </div>
            <button type="button" class="${s.saved ? "btn-secondary" : "btn-primary"}" data-toggle-save="${s.id}">
              ${escapeHTML(s.saved ? t("savedInLib") : t("saveToLib"))}
            </button>
          </article>
        `,
          )
          .join("")
      : `<p style="color:var(--text-muted);">${escapeHTML(t("noResults"))}</p>`;
  }

  function renderExplorerPage(main) {
    main.innerHTML = `
      <div class="breadcrumb"><span>${escapeHTML(t("myResearch"))}</span> / <span>${escapeHTML(t("navExplorer"))}</span></div>
      <header class="page-header">
        <div>
          <h1 class="page-title">${escapeHTML(t("explorerTitle"))}</h1>
          <p class="page-subtitle">${escapeHTML(t("explorerSub"))}</p>
        </div>
        <input type="search" id="explorerSearchInput" class="inline-input" style="min-width:250px;" value="${escapeHTML(state.explorerQuery)}" placeholder="${escapeHTML(t("explorerSearchPh"))}" />
      </header>

      <div class="cards-grid-4" id="explorerGrid"></div>
    `;

    renderExplorerGrid();

    const debouncedSearch = debounce((val) => {
      state.explorerQuery = val;
      renderExplorerGrid();
    }, 200);

    routeCleanupFns.push(() => debouncedSearch.cancel());
    document
      .getElementById("explorerSearchInput")
      .addEventListener("input", (e) => debouncedSearch(e.target.value));
  }

  /* ----- VIEW 6: PROJECTS ----- */
  function renderProjectsPage(main) {
    main.innerHTML = `
      <div class="breadcrumb"><span>${escapeHTML(t("myResearch"))}</span> / <span>${escapeHTML(t("navProjects"))}</span></div>
      <header class="page-header">
        <div>
          <h1 class="page-title">${escapeHTML(t("projectsTitle"))}</h1>
          <p class="page-subtitle">${escapeHTML(t("projectsSub"))}</p>
        </div>
        <button type="button" class="btn-primary" id="newProjectBtn">+ ${escapeHTML(t("newProject"))}</button>
      </header>

      <div class="cards-grid-3">
        ${PROJECTS.map(
          (p) => `
          <article class="card">
            <h3 class="inscription-title" style="font-size:1.18rem;">${escapeHTML(L(p.title))}</h3>
            <p style="font-size:0.84rem;color:var(--text-muted);margin:4px 0 14px;">${escapeHTML(L(p.site))} · ${p.count}</p>
            <div class="progress-track" role="progressbar" aria-valuenow="${p.progress}" aria-valuemin="0" aria-valuemax="100">
              <div class="progress-fill" style="width:${p.progress}%;"></div>
            </div>
            <div style="font-size:0.8rem;font-weight:700;margin-top:8px;color:var(--gold);">${p.progress}%</div>
          </article>
        `,
        ).join("")}
      </div>
    `;
  }

  /* ----- VIEW 7: HELP & FIELD GUIDE ----- */
  function renderHelpPage(main) {
    main.innerHTML = `
      <div class="breadcrumb"><span>${escapeHTML(t("myResearch"))}</span> / <span>${escapeHTML(t("navHelp"))}</span></div>
      <header class="page-header">
        <div>
          <h1 class="page-title">${escapeHTML(t("helpTitle"))}</h1>
          <p class="page-subtitle">${escapeHTML(t("helpSub"))}</p>
        </div>
      </header>
      <div class="hero-grid">
        <section class="card">
          <h2 class="section-heading">${escapeHTML(t("tipsTitle"))}</h2>
          <ul class="tips-list">
            <li class="tip-item"><span class="tip-icon">☀</span><span>${escapeHTML(t("tip1"))}</span></li>
            <li class="tip-item"><span class="tip-icon">📷</span><span>${escapeHTML(t("tip2"))}</span></li>
            <li class="tip-item"><span class="tip-icon">🔍</span><span>${escapeHTML(t("tip3"))}</span></li>
          </ul>
        </section>
        <section class="card-muted">
          <h2 class="section-heading">${escapeHTML(t("disclaimer"))}</h2>
          <p style="font-size:0.88rem;color:var(--text-muted);margin:0;">${escapeHTML(t("authSecurityNote"))}</p>
        </section>
      </div>
    `;
  }

  /* =========================================================
     9. ACCESSIBLE MODAL WITH FOCUS TRAP & RESTORE
     ========================================================= */
  function openModal(titleText, bodyHtml) {
    const modal = document.getElementById("detailModal");
    if (!modal) return;

    state.lastFocusedElement = document.activeElement;
    document.getElementById("detailModalTitle").textContent = titleText;
    document.getElementById("detailModalBody").innerHTML = bodyHtml;

    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");

    const closeBtn = document.getElementById("closeDetailModal");
    if (closeBtn) closeBtn.focus();
  }

  function closeModal() {
    const modal = document.getElementById("detailModal");
    if (!modal || !modal.classList.contains("open")) return;

    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");

    if (
      state.lastFocusedElement &&
      typeof state.lastFocusedElement.focus === "function"
    ) {
      state.lastFocusedElement.focus();
      state.lastFocusedElement = null;
    }
  }

  function openKingDetailModal(kingId) {
    const king = PHARAOHS.find((k) => k.id === kingId);
    if (!king) return;

    openModal(
      L(king.name),
      `
      <img src="${king.img}" alt="${escapeHTML(L(king.name))}" style="width:100%;height:190px;object-fit:cover;border-radius:12px;margin-bottom:14px;" />
      <div class="king-detail-cartouche-wrap">
        <div class="king-detail-era">
          <div class="king-detail-label">${escapeHTML(t("kingEraLabel"))}</div>
          <div class="king-detail-era-value">${escapeHTML(L(king.era))}</div>
        </div>
        <div class="king-detail-cartouche-block">
          <div class="king-detail-label">${escapeHTML(t("kingCartoucheLabel"))}</div>
          <span class="royal-featured-cartouche royal-featured-cartouche-under-name" dir="ltr">${king.cartouche}</span>
        </div>
      </div>
      <h4 style="margin:0 0 6px;font-size:0.92rem;color:var(--bg-primary);">${escapeHTML(t("kingAchievementsLabel"))}</h4>
      <p style="margin:0;font-size:0.9rem;line-height:1.7;color:var(--text-main);">${escapeHTML(L(king.details))}</p>
    `,
    );
  }

  function openSignDetailModal(signId) {
    const s = ALL_SIGNS.find((x) => x.id === signId);
    if (!s) return;

    openModal(
      `${s.char} ${L(s.name)}`,
      `
      <p><strong>${escapeHTML(t("gardinerCode"))}:</strong> ${escapeHTML(s.code)}</p>
      <p><strong>${escapeHTML(t("phoneticVal"))}:</strong> ${escapeHTML(s.phonetic)}</p>
      <p style="color:var(--text-muted);font-size:0.86rem;">${escapeHTML(L(s.savedDate))}</p>
    `,
    );
  }

  function openNewProjectModal() {
    openModal(
      t("newProject"),
      `
      <form id="newProjForm">
        <div class="form-group">
          <label class="form-label" for="projNameIn">${escapeHTML(t("projectNameLabel"))}</label>
          <input type="text" id="projNameIn" class="form-control" required maxlength="60" />
        </div>
        <div class="form-group">
          <label class="form-label" for="projSiteIn">${escapeHTML(t("projectSiteLabel"))}</label>
          <input type="text" id="projSiteIn" class="form-control" required maxlength="60" />
        </div>
        <button type="submit" class="btn-primary" style="width:100%">${escapeHTML(t("createBtn"))}</button>
      </form>
    `,
    );

    const form = document.getElementById("newProjForm");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const title = document.getElementById("projNameIn").value.trim();
        const site = document.getElementById("projSiteIn").value.trim();
        if (!title || !site) return;

        PROJECTS.unshift({
          id: "p-" + Date.now(),
          title: { ar: title, en: title, es: title, fr: title, tr: title },
          site: { ar: site, en: site, es: site, fr: site, tr: site },
          progress: 10,
          count: 1,
        });
        closeModal();
        renderCurrentRoute();
      });
    }
  }

  /* =========================================================
     10. SINGLE EVENT DELEGATION FOR MAIN WORKSPACE
     ========================================================= */
  function initMainEventDelegation() {
    const main = document.getElementById("mainContent");
    if (!main) return;

    main.addEventListener("click", async (e) => {
      // Route jumps
      const jumpBtn = e.target.closest("[data-route-jump]");
      if (jumpBtn) {
        navigateTo(jumpBtn.dataset.routeJump);
        return;
      }

      // Pharaoh modal
      const kingBtn = e.target.closest("[data-open-king]");
      if (kingBtn) {
        openKingDetailModal(kingBtn.dataset.openKing);
        return;
      }
      // ====================
      const writerModeBtn = e.target.closest("[data-writer-mode]");
      if (writerModeBtn) {
        state.writerMode = writerModeBtn.dataset.writerMode === "historical" ? "historical" : "phonetic";
        renderNameWriterPage(main);
        return;
      }

      const historicalTermBtn = e.target.closest("[data-historical-term]");
      if (historicalTermBtn) {
        state.selectedHistoricalTermId = historicalTermBtn.dataset.historicalTerm;
        renderNameWriterPage(main);
        return;
      }

      const copyHistoricalBtn = e.target.closest("#copyHistoricalGlyphBtn");
      if (copyHistoricalBtn) {
        const term = HISTORICAL_HIEROGLYPH_TERMS.find((item) => item.id === state.selectedHistoricalTermId);
        if (term && navigator.clipboard) {
          await navigator.clipboard.writeText(term.glyphs);
          showToast(t("copiedGlyphsToast"));
        }
        return;
      }

      const copyGlyphBtn = e.target.closest("#copyHieroglyphNameBtn");
      if (copyGlyphBtn) {
        const out = document.getElementById("writerGlyphsOutput");
        if (out && out.textContent && navigator.clipboard) {
          await navigator.clipboard.writeText(out.textContent);
          showToast(t("copiedGlyphsToast"));
        }
        return;
}

      // Open inscription in studio
      const openInsBtn = e.target.closest("[data-open-ins]");
      if (openInsBtn) {
        state.activeInscriptionId = openInsBtn.dataset.openIns;
        state.selectedSignIdx = 0;
        navigateTo("translation");
        return;
      }

      // Sign detail modal
      const openSignBtn = e.target.closest("[data-open-sign]");
      if (openSignBtn) {
        openSignDetailModal(openSignBtn.dataset.openSign);
        return;
      }

      // Trigger hidden file input
      const triggerFile = e.target.closest("#triggerFileBtn");
      if (triggerFile) {
        const input = document.getElementById("inscriptionFileInput");
        if (input) input.click();
        return;
      }

      // Run translation button
      const translateBtn = e.target.closest("#runTranslateBtn");
      if (translateBtn) {
        await executeInscriptionTranslation();
        return;
      }

      // Reading direction toggle (partial update)
      const rdirBtn = e.target.closest("[data-rdir]");
      if (rdirBtn) {
        state.readingDir = rdirBtn.dataset.rdir;
        updateStudioSignsPartial();
        return;
      }

      // Select glyph token in studio (partial update preserves textarea & scroll)
      const signToken = e.target.closest("[data-sign-idx]");
      if (signToken) {
        state.selectedSignIdx = Number(signToken.dataset.signIdx);
        updateStudioSignsPartial();
        return;
      }

      // Save researcher notes (partial badge update)
      const saveNotesBtn = e.target.closest("#saveNotesBtn");
      if (saveNotesBtn) {
        const ins = getActiveInscription();
        const input = document.getElementById("studioNotesInput");
        if (ins && input) {
          const text = input.value.trim();
          ins.notes = text;
          if (persistNote(ins.id, text)) {
            const badge = document.getElementById("noteSavedBadge");
            if (badge) badge.style.display = text ? "inline-flex" : "none";
            showToast(t("saveNotes"));
          }
        }
        return;
      }

      // Reopen archived translation from History
      const reopenEl = e.target.closest("[data-reopen-id]");
      if (reopenEl) {
        const id = reopenEl.dataset.reopenId;
        const meta = getHistoryMetadataList().find((x) => x.id === id);
        if (!meta || !isValidInscriptionRecord(meta)) return;

        let binaryImg = meta.fallbackImg || "../img2/inscription-1.jpg";
        try {
          const fromIdb = await ImageStoreDB.get(id);
          if (fromIdb) binaryImg = fromIdb;
        } catch (_) {}

        const existing = INSCRIPTIONS.find((x) => x.id === id);
        if (!existing) {
          INSCRIPTIONS.unshift({
            ...meta,
            img: binaryImg,
            statusType: "ok",
            date: {
              ar: meta.savedAt || "",
              en: meta.savedAt || "",
              es: meta.savedAt || "",
              fr: meta.savedAt || "",
              tr: meta.savedAt || "",
            },
          });
        }
        state.activeInscriptionId = id;
        state.selectedSignIdx = 0;
        navigateTo("translation");
        return;
      }

      // Delete item from History
      const deleteHistBtn = e.target.closest("[data-delete-history]");
      if (deleteHistBtn) {
        const id = deleteHistBtn.dataset.deleteHistory;
        try {
          const updated = getHistoryMetadataList().filter((x) => x.id !== id);
          localStorage.setItem(
            STORAGE_KEYS.HISTORY_META,
            JSON.stringify(updated),
          );
          await ImageStoreDB.remove(id).catch(() => {});
          renderSidebarNav();
          renderHistoryPage(main);
        } catch (_) {
          showToast(t("storageError"), true);
        }
        return;
      }

      // Library category filter
      const libCatBtn = e.target.closest("[data-lib-cat]");
      if (libCatBtn) {
        state.libraryFilter = libCatBtn.dataset.libCat;
        main
          .querySelectorAll("[data-lib-cat]")
          .forEach((b) => b.classList.toggle("active", b === libCatBtn));
        renderLibraryGrid();
        return;
      }

      // Toggle save sign in Explorer (persisted to localStorage)
      const toggleSaveBtn = e.target.closest("[data-toggle-save]");
      if (toggleSaveBtn) {
        const sign = ALL_SIGNS.find(
          (x) => x.id === toggleSaveBtn.dataset.toggleSave,
        );
        if (sign) {
          sign.saved = !sign.saved;
          persistSavedSignsState();
          renderSidebarNav();
          renderExplorerGrid();
        }
        return;
      }

      // Open New Project modal
      if (e.target.closest("#newProjectBtn")) {
        openNewProjectModal();
      }
    });
  }

  /* =========================================================
     11. THEME CUSTOMIZER & SIDEBAR COLLAPSE
     ========================================================= */
  function setThemeModalOpen(isOpen) {
    const fabBtn = document.getElementById("themeFabBtn");
    const drawer = document.getElementById("themeDrawer");
    const backdrop = document.getElementById("themeBackdrop");
    if (!drawer) return;

    drawer.classList.toggle("open", isOpen);
    if (backdrop) backdrop.classList.toggle("open", isOpen);
    if (fabBtn) fabBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
    drawer.setAttribute("aria-hidden", isOpen ? "false" : "true");
  }

  function initThemeCustomizer() {
    const fabBtn = document.getElementById("themeFabBtn");
    const drawer = document.getElementById("themeDrawer");
    const backdrop = document.getElementById("themeBackdrop");
    const closeBtn = document.getElementById("closeThemeDrawer");
    const modeCards = document.querySelectorAll("[data-theme-mode]");
    const swatchBtns = document.querySelectorAll("#themeSwatches .swatch-btn");
    const fontSelect = document.getElementById("uiFontSelect");

    if (!fabBtn || !drawer) return;

    function applyThemePrefs(prefs) {
      document.documentElement.setAttribute("data-theme", prefs.mode);
      document.documentElement.style.setProperty("--bg-primary", prefs.accent);
      document.documentElement.style.setProperty("--font-sans", prefs.font);

      modeCards.forEach((card) => {
        const isMatch = card.dataset.themeMode === prefs.mode;
        card.classList.toggle("active", isMatch);
        const radio = card.querySelector("input");
        if (radio) radio.checked = isMatch;
      });

      swatchBtns.forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.accent === prefs.accent);
      });

      if (fontSelect) fontSelect.value = prefs.font;

      try {
        localStorage.setItem(STORAGE_KEYS.THEME, JSON.stringify(prefs));
      } catch (_) {}
    }

    let currentPrefs = {
      mode: "light",
      accent: "#153e32",
      font: "'Cairo', sans-serif",
    };

    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.THEME));
      if (saved && saved.mode && saved.accent && saved.font) {
        currentPrefs = saved;
      }
    } catch (_) {}

    applyThemePrefs(currentPrefs);

    fabBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setThemeModalOpen(!drawer.classList.contains("open"));
    });

    if (closeBtn) {
      closeBtn.addEventListener("click", () => setThemeModalOpen(false));
    }

    if (backdrop) {
      backdrop.addEventListener("click", () => setThemeModalOpen(false));
    }

    drawer.addEventListener("click", (e) => e.stopPropagation());

    document.addEventListener("click", () => {
      if (drawer.classList.contains("open")) setThemeModalOpen(false);
    });

    modeCards.forEach((card) => {
      card.addEventListener("click", () => {
        currentPrefs.mode = card.dataset.themeMode;
        applyThemePrefs(currentPrefs);
      });
    });

    swatchBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        currentPrefs.accent = btn.dataset.accent;
        applyThemePrefs(currentPrefs);
      });
    });

    if (fontSelect) {
      fontSelect.addEventListener("change", (e) => {
        currentPrefs.font = e.target.value;
        applyThemePrefs(currentPrefs);
      });
    }
  }

  function initSidebarCollapse() {
    const sidebarCollapseBtn = document.getElementById("sidebarCollapseBtn");
    const appShell = document.querySelector(".app-shell");
    const appSidebar = document.getElementById("appSidebar");
    const mobileMenuBtn = document.getElementById("mobileMenuBtn");

    if (!sidebarCollapseBtn || !appShell || !appSidebar) return;

    try {
      if (
        localStorage.getItem(STORAGE_KEYS.SIDEBAR) === "true" &&
        window.innerWidth > 980
      ) {
        appShell.classList.add("sidebar-collapsed");
        sidebarCollapseBtn.setAttribute("aria-expanded", "false");
      }
    } catch (_) {}

    sidebarCollapseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (window.innerWidth <= 980) {
        const isOpen = appSidebar.classList.toggle("open");
        sidebarCollapseBtn.setAttribute(
          "aria-expanded",
          isOpen ? "true" : "false",
        );
        if (mobileMenuBtn) {
          mobileMenuBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
        }
      } else {
        const isCollapsed = appShell.classList.toggle("sidebar-collapsed");
        sidebarCollapseBtn.setAttribute(
          "aria-expanded",
          isCollapsed ? "false" : "true",
        );
        try {
          localStorage.setItem(
            STORAGE_KEYS.SIDEBAR,
            isCollapsed ? "true" : "false",
          );
        } catch (_) {}
      }
    });

    document.addEventListener("click", (e) => {
      if (
        window.innerWidth <= 980 &&
        appSidebar.classList.contains("open") &&
        !appSidebar.contains(e.target) &&
        e.target !== sidebarCollapseBtn &&
        !sidebarCollapseBtn.contains(e.target) &&
        (!mobileMenuBtn || !mobileMenuBtn.contains(e.target))
      ) {
        appSidebar.classList.remove("open");
        sidebarCollapseBtn.setAttribute("aria-expanded", "false");
        if (mobileMenuBtn) mobileMenuBtn.setAttribute("aria-expanded", "false");
      }
    });
  }

  /* =========================================================
     12. GLOBAL SEARCH & INITIALIZATION
     ========================================================= */
  function initGlobalSearch() {
    const searchInput = document.getElementById("globalSearchInput");
    const searchRes = document.getElementById("globalSearchResults");
    if (!searchInput || !searchRes) return null;

    const runGlobalSearch = debounce((q) => {
      const term = q.trim().toLowerCase();
      if (!term) {
        searchRes.classList.remove("open");
        return;
      }

      const hits = [
        ...PHARAOHS.filter(
          (k) =>
            L(k.name).toLowerCase().includes(term) ||
            L(k.era).toLowerCase().includes(term),
        ).map((k) => ({
          type: "king",
          id: k.id,
          label: L(k.name),
          sub: L(k.era),
        })),
        ...INSCRIPTIONS.filter((i) =>
          L(i.title).toLowerCase().includes(term),
        ).map((i) => ({
          type: "ins",
          id: i.id,
          label: L(i.title),
          sub: L(i.date),
        })),
        ...ALL_SIGNS.filter(
          (s) =>
            s.code.toLowerCase().includes(term) ||
            L(s.name).toLowerCase().includes(term) ||
            s.phonetic.toLowerCase().includes(term),
        ).map((s) => ({
          type: "sign",
          id: s.id,
          label: `${s.char} ${L(s.name)}`,
          sub: `${s.code} · ${s.phonetic}`,
        })),
      ].slice(0, 6);

      searchRes.innerHTML = hits.length
        ? hits
            .map(
              (h) =>
                `<button type="button" class="search-result-item" data-hit-type="${h.type}" data-hit-id="${h.id}"><span>${escapeHTML(h.label)}</span><span class="code-tag">${escapeHTML(h.sub)}</span></button>`,
            )
            .join("")
        : `<div style="padding:12px;font-size:0.84rem;color:var(--text-muted);text-align:center;">${escapeHTML(t("noResults"))}</div>`;
      searchRes.classList.add("open");
    }, 300);

    searchInput.addEventListener("input", (e) =>
      runGlobalSearch(e.target.value),
    );

    searchRes.addEventListener("click", (e) => {
      e.stopPropagation();
      const btn = e.target.closest(".search-result-item");
      if (!btn) return;
      searchRes.classList.remove("open");
      if (btn.dataset.hitType === "ins") {
        state.activeInscriptionId = btn.dataset.hitId;
        navigateTo("translation");
      } else if (btn.dataset.hitType === "king") {
        openKingDetailModal(btn.dataset.hitId);
      } else {
        openSignDetailModal(btn.dataset.hitId);
      }
    });

    return searchRes;
  }

  function init() {
    // Handle failed royal portrait images without inline onerror attributes.
    // This keeps the page compatible with the strict script-src 'self' CSP.
    document.addEventListener("error", (event) => {
      const failedImage = event.target;
      if (failedImage instanceof HTMLImageElement && failedImage.classList.contains("royal-featured-king-image")) {
        failedImage.style.display = "none";
        const imageFrame = failedImage.parentElement;
        if (imageFrame) imageFrame.classList.add("image-unavailable");
      }
    }, true);

    const langBtn = document.getElementById("langMenuBtn");
    const langDd = document.getElementById("langDropdown");
    if (langBtn && langDd) {
      langBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const open = langDd.classList.toggle("open");
        langBtn.setAttribute("aria-expanded", open ? "true" : "false");
      });
      langDd.querySelectorAll("[data-lang]").forEach((btn) => {
        btn.addEventListener("click", () => {
          langDd.classList.remove("open");
          langBtn.setAttribute("aria-expanded", "false");
          applyBrowserLanguage(btn.dataset.lang);
        });
      });
    }

    const notifBtn = document.getElementById("notifBtn");
    const notifDd = document.getElementById("notifDropdown");
    if (notifBtn && notifDd) {
      notifBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const open = notifDd.classList.toggle("open");
        notifBtn.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }

    const searchRes = initGlobalSearch();

    const sidebarNav = document.getElementById("sidebarNav");
    if (sidebarNav) {
      sidebarNav.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-route]");
        if (btn) navigateTo(btn.dataset.route);
      });
    }

    const helpNavBtn = document.getElementById("helpNavBtn");
    if (helpNavBtn) {
      helpNavBtn.addEventListener("click", () => navigateTo("help"));
    }

    const brandHomeBtn = document.getElementById("brandHomeBtn");
    if (brandHomeBtn) {
      brandHomeBtn.addEventListener("click", () => navigateTo("overview"));
    }

    document.querySelectorAll("[data-footer-route]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigateTo(btn.dataset.footerRoute);
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    const scrollTopBtn = document.getElementById("scrollTopBtn");
    if (scrollTopBtn) {
      const toggleScrollBtn = () => {
        scrollTopBtn.classList.toggle("visible", window.scrollY > 250);
      };
      window.addEventListener("scroll", toggleScrollBtn, { passive: true });
      toggleScrollBtn();

      scrollTopBtn.addEventListener("click", () => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    const mobileMenuBtn = document.getElementById("mobileMenuBtn");
    if (mobileMenuBtn) {
      mobileMenuBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const sb = document.getElementById("appSidebar");
        if (!sb) return;
        const open = sb.classList.toggle("open");
        mobileMenuBtn.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }

    // Modal controls & focus trap
    const closeDetailModal = document.getElementById("closeDetailModal");
    const detailModal = document.getElementById("detailModal");
    if (closeDetailModal && detailModal) {
      closeDetailModal.addEventListener("click", closeModal);
      detailModal.addEventListener("click", (e) => {
        if (e.target === detailModal) closeModal();
      });
      detailModal.addEventListener("keydown", (e) => {
        if (e.key !== "Tab") return;
        const focusables = detailModal.querySelectorAll(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      });
    }

    document.addEventListener("click", () => {
      if (langDd) langDd.classList.remove("open");
      if (notifDd) notifDd.classList.remove("open");
      if (searchRes) searchRes.classList.remove("open");
      const accDd = document.getElementById("accountDropdown");
      if (accDd) accDd.classList.remove("open");
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeModal();
        if (langDd) langDd.classList.remove("open");
        if (notifDd) notifDd.classList.remove("open");
        setThemeModalOpen(false);
      }
    });

    window.addEventListener("hashchange", () => {
      const hashRoute = window.location.hash.replace("#", "");
      if (VALID_ROUTES.has(hashRoute) && hashRoute !== state.route) {
        navigateTo(hashRoute, false);
      }
    });

    window.addEventListener("beforeunload", revokeAllObjectUrls);

    loadSavedNotes();
    loadSavedSignsState();
    initMainEventDelegation();
    initSidebarCollapse();
    initThemeCustomizer();

    const initialHash = window.location.hash.replace("#", "");
    if (VALID_ROUTES.has(initialHash)) {
      state.route = initialHash;
    }

    let savedLang = "ar";
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.LANG);
      if (stored && I18N[stored]) savedLang = stored;
    } catch (_) {}

    applyBrowserLanguage(savedLang);
    checkBackendSession();
  }

  window.addEventListener("DOMContentLoaded", init);
/* ----- CURATED HISTORICAL HIEROGLYPHIC STARTER DICTIONARY ----- */
  const HISTORICAL_HIEROGLYPH_TERMS = [
    {
      id: "eye",
      title: { ar: "العين", en: "Eye" },
      glyphs: "𓁹",
      transliteration: "ỉrt",
      code: "D4",
      category: { ar: "علامة دلالية / كلمة-علامة", en: "Ideogram / word-sign" },
      meaning: { ar: "العين؛ وتُستخدم العلامة D4 للدلالة على كلمة العين في سياقاتها.", en: "Eye; sign D4 can function as the word-sign for ‘eye’ in context." },
      note: { ar: "هذه علامة العين D4، وليست عين الوجات ذات العلامات الصقرية.", en: "This is the D4 eye sign, not the falcon-marked Wedjat eye." },
      source: "Gardiner D4"
    },
    {
      id: "wedjat",
      title: { ar: "عين الوجات", en: "Wedjat Eye" },
      glyphs: "𓂀",
      transliteration: "wḏꜣt",
      code: "D10",
      category: { ar: "رمز / علامة دلالية", en: "Emblem / ideogram" },
      meaning: { ar: "عين حورس السليمة أو المستعادة، ورمز للحماية والكمال.", en: "The sound or restored Eye of Horus; an emblem associated with protection and wholeness." },
      note: { ar: "الرمز 𓂀 هو علامة الوجات؛ لا يُعامل هنا كتهجئة حرفية لعبارة «عين حورس» كاملة.", en: "The sign 𓂀 is the Wedjat emblem; it is not treated here as a full literal spelling of the phrase ‘Eye of Horus’." },
      source: "Gardiner D10"
    },
    {
      id: "horus",
      title: { ar: "حورس", en: "Horus" },
      glyphs: "𓅃",
      transliteration: "Ḥr",
      code: "G5",
      category: { ar: "علامة اسمية / لوغوغرام", en: "Logogram" },
      meaning: { ar: "الصقر بوصفه علامة اسمية للإله حورس في بعض الكتابات.", en: "The falcon sign used as a logogram for the god Horus in certain writings." },
      note: { ar: "قد تختلف كتابة الاسم بحسب العصر والصيغة والسياق؛ هذه علامة اسمية مختصرة وليست عرضًا لكل تهجئاته.", en: "The spelling can vary by period, form, and context; this is a concise logographic form, not every attested spelling." },
      source: "Gardiner G5"
    },
    {
      id: "ankh",
      title: { ar: "عنخ – الحياة", en: "Ankh – Life" },
      glyphs: "𓋹",
      transliteration: "ꜥnḫ",
      code: "S34",
      category: { ar: "علامة ثلاثية الصوت / كلمة-علامة", en: "Triliteral / word-sign" },
      meaning: { ar: "الحياة أو يحيا؛ وتُستخدم العلامة نفسها للدلالة على معنى الحياة.", en: "Life or to live; the sign itself can function as the word-sign for life." },
      note: { ar: "في الكتابات الصوتية قد تظهر تهجئات أطول بعلامات مكمّلة، بحسب الكلمة والسياق.", en: "Phonetic spellings may include additional signs, depending on the word and context." },
      source: "Gardiner S34"
    },
    {
      id: "house", title: { ar: "بيت / منزل", en: "House" }, glyphs: "𓉐", transliteration: "pr", code: "O1",
      categoryKey: "objects", category: { ar: "أماكن ومبانٍ", en: "Places & buildings" },
      meaning: { ar: "بيت أو مبنى؛ وتُستخدم علامة O1 بوصفها علامة تصويرية/كلمة-علامة لكلمة pr.", en: "House or building; O1 can function as an ideogram or word-sign for pr." },
      note: { ar: "هذه علامة كلمة شائعة، وقد تختلف التهجئة الصوتية في النصوص بحسب الصيغة والسياق.", en: "This is a common word-sign; phonetic complements and spelling can vary by context." }, source: "Gardiner O1; TLA lemma search: pr"
    },
    {
      id: "god", title: { ar: "إله / إلهة", en: "God / deity" }, glyphs: "𓊹", transliteration: "nṯr", code: "R8",
      categoryKey: "deities", category: { ar: "الدين والآلهة", en: "Religion & deities" },
      meaning: { ar: "إله أو كيان إلهي؛ وتُستخدم العلامة R8 للدلالة على nṯr.", en: "A god or divine being; sign R8 is used as a word-sign for nṯr." },
      note: { ar: "تُضاف أحيانًا علامات صوتية أو مخصصات لتحديد القراءة أو السياق.", en: "Phonetic complements or determinatives may be added to clarify reading or context." }, source: "Gardiner R8; TLA lexical corpus"
    },
    {
      id: "sun", title: { ar: "الشمس", en: "Sun" }, glyphs: "𓇳", transliteration: "rꜥ", code: "N5",
      categoryKey: "nature", category: { ar: "الطبيعة والكون", en: "Nature & cosmos" },
      meaning: { ar: "قرص الشمس؛ وترتبط العلامة N5 بكلمة rꜥ وباسم رع في سياقات مختلفة.", en: "The sun disk; N5 is associated with rꜥ and the name Re in different contexts." },
      note: { ar: "العلامة لا تكفي وحدها لتحديد كل استعمال؛ يحدد السياق إن كانت تشير للشمس أو تدخل في كتابة اسم رع.", en: "The sign alone does not determine every use; context distinguishes the sun from spellings of the name Re." }, source: "Gardiner N5; TLA lexical corpus"
    },
    {
      id: "offering", title: { ar: "قربان / تقدمة", en: "Offering" }, glyphs: "𓊵", transliteration: "ḥtp", code: "R4",
      categoryKey: "concepts", category: { ar: "العبادة والمفاهيم", en: "Ritual & concepts" },
      meaning: { ar: "تقدمة أو قربان، وقد يأتي اللفظ بمعاني مرتبطة بالرضا أو السكون بحسب السياق.", en: "Offering; the word can also carry senses related to satisfaction or being at peace, depending on context." },
      note: { ar: "هذه علامة كلمة شائعة لـ ḥtp؛ لا ينبغي اعتبارها ترجمة ثابتة لكل ظهور للعلامة.", en: "This is a common word-sign for ḥtp; it should not be treated as a fixed translation in every occurrence." }, source: "Gardiner R4; TLA lexical corpus"
    }
  ];

/* ----- PHONETIC HIEROGLYPHIC NAME MAPPER ----- */
  const HIEROGLYPH_ALPHABET = {
    // Arabic mapping
    "ا": { char: "𓄿", code: "G1", phon: "ꜣ" },
    "أ": { char: "𓄿", code: "G1", phon: "ꜣ" },
    "إ": { char: "𓇋", code: "M17", phon: "j" },
    "آ": { char: "𓄿", code: "G1", phon: "ꜣ" },
    "ب": { char: "𓃀", code: "D58", phon: "b" },
    "ت": { char: "𓏏", code: "X1", phon: "t" },
    "ث": { char: "𓍿", code: "V13", phon: "ṯ" },
    "ج": { char: "𓎼", code: "W11", phon: "g" },
    "ح": { char: "𓎛", code: "V28", phon: "ḥ" },
    "خ": { char: "𓐍", code: "Aa1", phon: "ḫ" },
    "د": { char: "𓂧", code: "D46", phon: "d" },
    "ذ": { char: "𓆓", code: "I10", phon: "ḏ" },
    "ر": { char: "𓂋", code: "D21", phon: "r" },
    "ز": { char: "𓊃", code: "O34", phon: "z" },
    "س": { char: "𓋴", code: "S29", phon: "s" },
    "ش": { char: "𓈙", code: "N37", phon: "š" },
    "ص": { char: "𓋴", code: "S29", phon: "s" },
    "ض": { char: "𓂧", code: "D46", phon: "d" },
    "ط": { char: "𓏏", code: "X1", phon: "t" },
    "ظ": { char: "𓆓", code: "I10", phon: "ḏ" },
    "ع": { char: "𓂝", code: "D36", phon: "ꜥ" },
    "غ": { char: "𓎼", code: "W11", phon: "g" },
    "ف": { char: "𓆑", code: "I9", phon: "f" },
    "ق": { char: "𓈎", code: "N29", phon: "q" },
    "ك": { char: "𓎡", code: "V31", phon: "k" },
    "ل": { char: "𓃭", code: "E23", phon: "l" },
    "م": { char: "𓅓", code: "G17", phon: "m" },
    "ن": { char: "𓈖", code: "N35", phon: "n" },
    "ه": { char: "𓉔", code: "O4", phon: "h" },
    "ة": { char: "𓏏", code: "X1", phon: "t" },
    "و": { char: "𓅱", code: "G43", phon: "w" },
    "ي": { char: "𓇋", code: "M17", phon: "j" },
    "ى": { char: "𓇋", code: "M17", phon: "j" },

    // English mapping
    a: { char: "𓄿", code: "G1", phon: "ꜣ" },
    b: { char: "𓃀", code: "D58", phon: "b" },
    c: { char: "𓎡", code: "V31", phon: "k" },
    d: { char: "𓂧", code: "D46", phon: "d" },
    e: { char: "𓇋", code: "M17", phon: "j" },
    f: { char: "𓆑", code: "I9", phon: "f" },
    g: { char: "𓎼", code: "W11", phon: "g" },
    h: { char: "𓎛", code: "V28", phon: "ḥ" },
    i: { char: "𓇋", code: "M17", phon: "j" },
    j: { char: "𓆓", code: "I10", phon: "ḏ" },
    k: { char: "𓎡", code: "V31", phon: "k" },
    l: { char: "𓃭", code: "E23", phon: "l" },
    m: { char: "𓅓", code: "G17", phon: "m" },
    n: { char: "𓈖", code: "N35", phon: "n" },
    o: { char: "𓅱", code: "G43", phon: "w" },
    p: { char: "𓊪", code: "Q3", phon: "p" },
    q: { char: "𓈎", code: "N29", phon: "q" },
    r: { char: "𓂋", code: "D21", phon: "r" },
    s: { char: "𓋴", code: "S29", phon: "s" },
    t: { char: "𓏏", code: "X1", phon: "t" },
    u: { char: "𓅱", code: "G43", phon: "w" },
    v: { char: "𓆑", code: "I9", phon: "f" },
    w: { char: "𓅱", code: "G43", phon: "w" },
    x: { char: "𓎡𓋴", code: "V31+S29", phon: "ks" },
    y: { char: "𓇌", code: "M17A", phon: "y" },
    z: { char: "𓊃", code: "O34", phon: "z" },
  };

  function transliterateNameToGlyphs(rawText) {
    const clean = String(rawText || "").trim().toLowerCase();
    const tokens = [];

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1] || "";

      if (ch === " ") {
        tokens.push({ letter: " ", char: " ", code: "—", phon: " " });
        continue;
      }

      // Digraphs in English (sh, kh, th)
      const pair = ch + next;
      if (pair === "sh") {
        tokens.push({ letter: "SH", char: "𓈙", code: "N37", phon: "š" });
        i++;
        continue;
      }
      if (pair === "kh") {
        tokens.push({ letter: "KH", char: "𓐍", code: "Aa1", phon: "ḫ" });
        i++;
        continue;
      }
      if (pair === "th") {
        tokens.push({ letter: "TH", char: "𓍿", code: "V13", phon: "ṯ" });
        i++;
        continue;
      }

      const mapped = HIEROGLYPH_ALPHABET[ch];
      if (mapped) {
        tokens.push({
          letter: ch.toUpperCase(),
          char: mapped.char,
          code: mapped.code,
          phon: mapped.phon,
        });
      }
    }
    return tokens;
  }

  function updateNameWriterOutput() {
    const tokens = transliterateNameToGlyphs(state.writerNameInput);
    const glyphString = tokens.map((x) => x.char).join("");
    const phonString = tokens
      .filter((x) => x.phon.trim())
      .map((x) => x.phon)
      .join("·");

    const cartoucheEl = document.getElementById("writerCartoucheBox");
    const glyphsTextEl = document.getElementById("writerGlyphsOutput");
    const phonOutputEl = document.getElementById("writerPhoneticOutput");
    const breakdownEl = document.getElementById("writerBreakdownGrid");

    if (cartoucheEl) {
      cartoucheEl.classList.toggle("is-cartouche", state.writerUseCartouche);
    }
    if (glyphsTextEl) {
      glyphsTextEl.textContent = glyphString || "𓇋𓅓𓈖";
    }
    if (phonOutputEl) {
      phonOutputEl.textContent = phonString || "—";
    }
    if (breakdownEl) {
      const visibleTokens = tokens.filter((x) => x.letter !== " ");
      breakdownEl.innerHTML = visibleTokens
        .map(
          (tok) => `
          <div class="glyph-token" style="cursor:default;">
            <span class="glyph-token-char">${tok.char}</span>
            <span class="glyph-token-code">${escapeHTML(tok.letter)} · ${escapeHTML(tok.code)}</span>
          </div>
        `,
        )
        .join("");
    }
  }

  function renderNameWriterPage(main) {
    const isArabic = state.lang === "ar";
    const normalizedQuery = String(state.historicalDictionaryQuery || "").trim().toLocaleLowerCase();
    const filteredHistoricalTerms = HISTORICAL_HIEROGLYPH_TERMS.filter((item) => {
      const haystack = [item.title.ar, item.title.en, item.transliteration, item.code, item.glyphs, item.meaning.ar, item.meaning.en].join(" ").toLocaleLowerCase();
      const matchesQuery = !normalizedQuery || haystack.includes(normalizedQuery);
      const matchesCategory = state.historicalDictionaryCategory === "all" || (item.categoryKey || "symbols") === state.historicalDictionaryCategory;
      return matchesQuery && matchesCategory;
    });
    const selectedTerm = HISTORICAL_HIEROGLYPH_TERMS.find((item) => item.id === state.selectedHistoricalTermId) || HISTORICAL_HIEROGLYPH_TERMS[0];
    const historicalCards = filteredHistoricalTerms.map((item) => `
      <button type="button" class="historical-glyph-card ${item.id === selectedTerm.id ? "active" : ""}" data-historical-term="${item.id}" aria-pressed="${item.id === selectedTerm.id}">
        <span class="historical-glyph-card-symbol">${item.glyphs}</span>
        <span class="historical-glyph-card-title">${escapeHTML(L(item.title))}</span>
        <span class="historical-glyph-card-reading">${escapeHTML(item.transliteration)}</span>
      </button>
    `).join("");

    main.innerHTML = `
      <div class="breadcrumb"><span>${escapeHTML(t("myResearch"))}</span> / <span>${escapeHTML(t("navNameWriter"))}</span></div>
      <header class="page-header">
        <div>
          <h1 class="page-title">${escapeHTML(t("nameWriterTitle"))}</h1>
          <p class="page-subtitle">${escapeHTML(t("nameWriterSub"))}</p>
        </div>
      </header>

      <section class="writer-mode-switch card" aria-label="${isArabic ? "طريقة الكتابة" : "Writing method"}">
        <button type="button" class="writer-mode-btn ${state.writerMode === "phonetic" ? "active" : ""}" data-writer-mode="phonetic" aria-pressed="${state.writerMode === "phonetic"}">
          <span class="writer-mode-number">01</span>
          <span><strong>${isArabic ? "اكتب اسمك" : "Write your name"}</strong><small>${isArabic ? "تحويل صوتي للأسماء الحديثة" : "Phonetic rendering of modern names"}</small></span>
        </button>
        <button type="button" class="writer-mode-btn ${state.writerMode === "historical" ? "active" : ""}" data-writer-mode="historical" aria-pressed="${state.writerMode === "historical"}">
          <span class="writer-mode-number">02</span>
          <span><strong>${isArabic ? "الكلمات المصرية القديمة" : "Ancient Egyptian words"}</strong><small>${isArabic ? "علامات وكلمات موثقة تاريخيًا" : "Historically attested signs and words"}</small></span>
        </button>
      </section>

      ${state.writerMode === "phonetic" ? `
        <div class="studio-grid">
          <section class="card">
            <div class="form-group">
              <label class="form-label" for="hieroglyphNameInput">${escapeHTML(t("nameInputLabel"))}</label>
              <input type="text" id="hieroglyphNameInput" class="form-control" maxlength="32"
                value="${escapeHTML(state.writerNameInput)}"
                placeholder="${escapeHTML(t("nameInputPh"))}" />
            </div>

            <label class="writer-cartouche-toggle">
              <input type="checkbox" id="toggleCartoucheChk" ${state.writerUseCartouche ? "checked" : ""} />
              <span>${escapeHTML(t("cartoucheStyleLabel"))}</span>
            </label>

            <div style="margin-bottom:14px;">
              <button type="button" class="btn-primary" id="copyHieroglyphNameBtn" style="width:100%;">
                <span>${escapeHTML(t("copyGlyphsBtn"))}</span>
              </button>
            </div>

            <p class="writer-method-note">${escapeHTML(t("nameWriterNote"))}</p>
          </section>

          <section class="card writer-output-card">
            <div id="writerCartoucheBox" class="royal-cartouche ${state.writerUseCartouche ? "is-cartouche" : ""}">
              <span id="writerGlyphsOutput" class="royal-cartouche-glyphs"></span>
            </div>
            <div id="writerPhoneticOutput" class="writer-phonetic-output"></div>
          </section>
        </div>

        <section class="card writer-breakdown-card">
          <h2 class="section-heading">${escapeHTML(t("detectedSigns"))}</h2>
          <div id="writerBreakdownGrid" class="writer-breakdown-grid"></div>
        </section>
      ` : `
        <section class="historical-dictionary card">
          <div class="historical-dictionary-heading">
            <div>
              <h2>${isArabic ? "قاموس العلامات والكلمات" : "Signs & Words Dictionary"}</h2>
              <p>${isArabic ? "اختر مدخلًا لعرض العلامة وقراءتها ودلالتها." : "Select an entry to view its sign, transliteration, and meaning."}</p>
            </div>
            <span class="historical-dictionary-count" id="historicalDictionaryCount">${filteredHistoricalTerms.length} / ${HISTORICAL_HIEROGLYPH_TERMS.length} ${isArabic ? "مدخلًا" : "entries"}</span>
          </div>
          <div class="historical-dictionary-tools">
            <label class="historical-search-wrap"><span>${isArabic ? "ابحث عن كلمة أو معنى أو رمز" : "Search word, meaning, or sign"}</span><input type="search" id="historicalDictionarySearch" class="form-control" value="${escapeHTML(state.historicalDictionaryQuery)}" placeholder="${isArabic ? "مثال: pr أو بيت أو O1" : "e.g. pr, house, or O1"}" /></label>
            <label class="historical-category-wrap"><span>${isArabic ? "التصنيف" : "Category"}</span><select id="historicalDictionaryCategory" class="form-control">
              <option value="all" ${state.historicalDictionaryCategory === "all" ? "selected" : ""}>${isArabic ? "كل التصنيفات" : "All categories"}</option>
              <option value="deities" ${state.historicalDictionaryCategory === "deities" ? "selected" : ""}>${isArabic ? "الدين والآلهة" : "Religion & deities"}</option>
              <option value="nature" ${state.historicalDictionaryCategory === "nature" ? "selected" : ""}>${isArabic ? "الطبيعة والكون" : "Nature & cosmos"}</option>
              <option value="objects" ${state.historicalDictionaryCategory === "objects" ? "selected" : ""}>${isArabic ? "أماكن ومبانٍ" : "Places & buildings"}</option>
              <option value="concepts" ${state.historicalDictionaryCategory === "concepts" ? "selected" : ""}>${isArabic ? "العبادة والمفاهيم" : "Ritual & concepts"}</option>
              <option value="symbols" ${state.historicalDictionaryCategory === "symbols" ? "selected" : ""}>${isArabic ? "العلامات والرموز" : "Signs & symbols"}</option>
            </select></label>
          </div>
          <div class="historical-dictionary-grid" id="historicalDictionaryGrid">${historicalCards || `<p class="historical-empty-state">${isArabic ? "مفيش نتائج مطابقة. جرّب كلمة أو رمز تاني." : "No matching entries. Try another word or sign."}</p>`}</div>
          <article class="historical-term-detail" aria-live="polite">
            <div class="historical-term-main">
              <div class="historical-term-symbol">${selectedTerm.glyphs}</div>
              <div>
                <h3>${escapeHTML(L(selectedTerm.title))}</h3>
                <p class="historical-term-transliteration">${escapeHTML(selectedTerm.transliteration)} <span>· ${escapeHTML(selectedTerm.code)}</span></p>
                <span class="historical-term-category">${escapeHTML(L(selectedTerm.category))}</span>
              </div>
            </div>
            <p class="historical-term-meaning">${escapeHTML(L(selectedTerm.meaning))}</p>
            <p class="historical-term-note">${escapeHTML(L(selectedTerm.note))}</p>
            <div class="historical-term-footer">
              <small>${isArabic ? "مرجع العلامة:" : "Sign reference:"} ${escapeHTML(selectedTerm.source)}</small>
              <button type="button" class="btn-primary" id="copyHistoricalGlyphBtn">${isArabic ? "نسخ العلامة" : "Copy sign"}</button>
            </div>
          </article>
          <p class="historical-dictionary-disclaimer">${isArabic ? "تنبيه علمي: العلامة الواحدة قد تكون كلمة-علامة أو عنصرًا داخل تهجئة أطول. لا تمثل هذه المعاينة ترجمة آلية لعبارات عربية حديثة." : "Scholarly note: a single sign may function as a word-sign or as part of a longer spelling. This preview is not an automatic translation of modern Arabic phrases."}</p>
        </section>
      `}
    `;

    if (state.writerMode === "historical") {
      const searchInput = document.getElementById("historicalDictionarySearch");
      const categorySelect = document.getElementById("historicalDictionaryCategory");
      if (searchInput) searchInput.addEventListener("input", (event) => {
        state.historicalDictionaryQuery = event.target.value;
        const cursor = event.target.selectionStart;
        const grid = document.getElementById("historicalDictionaryGrid");
        const count = document.getElementById("historicalDictionaryCount");
        const query = state.historicalDictionaryQuery.trim().toLocaleLowerCase();
        const matches = HISTORICAL_HIEROGLYPH_TERMS.filter((item) => {
          const haystack = [item.title.ar, item.title.en, item.transliteration, item.code, item.glyphs, item.meaning.ar, item.meaning.en].join(" ").toLocaleLowerCase();
          return (!query || haystack.includes(query)) && (state.historicalDictionaryCategory === "all" || (item.categoryKey || "symbols") === state.historicalDictionaryCategory);
        });
        if (count) count.textContent = `${matches.length} / ${HISTORICAL_HIEROGLYPH_TERMS.length} ${isArabic ? "مدخلًا" : "entries"}`;
        if (grid) grid.innerHTML = matches.length ? matches.map((item) => `<button type="button" class="historical-glyph-card ${item.id === state.selectedHistoricalTermId ? "active" : ""}" data-historical-term="${item.id}" aria-pressed="${item.id === state.selectedHistoricalTermId}"><span class="historical-glyph-card-symbol">${item.glyphs}</span><span class="historical-glyph-card-title">${escapeHTML(L(item.title))}</span><span class="historical-glyph-card-reading">${escapeHTML(item.transliteration)}</span></button>`).join("") : `<p class="historical-empty-state">${isArabic ? "مفيش نتائج مطابقة. جرّب كلمة أو رمز تاني." : "No matching entries. Try another word or sign."}</p>`;
        event.target.setSelectionRange(cursor, cursor);
      });
      if (categorySelect) categorySelect.addEventListener("change", (event) => {
        state.historicalDictionaryCategory = event.target.value;
        const query = state.historicalDictionaryQuery.trim().toLocaleLowerCase();
        const matches = HISTORICAL_HIEROGLYPH_TERMS.filter((item) => {
          const haystack = [item.title.ar, item.title.en, item.transliteration, item.code, item.glyphs, item.meaning.ar, item.meaning.en].join(" ").toLocaleLowerCase();
          return (!query || haystack.includes(query)) && (state.historicalDictionaryCategory === "all" || (item.categoryKey || "symbols") === state.historicalDictionaryCategory);
        });
        const grid = document.getElementById("historicalDictionaryGrid");
        const count = document.getElementById("historicalDictionaryCount");
        if (count) count.textContent = `${matches.length} / ${HISTORICAL_HIEROGLYPH_TERMS.length} ${isArabic ? "مدخلًا" : "entries"}`;
        if (grid) grid.innerHTML = matches.length ? matches.map((item) => `<button type="button" class="historical-glyph-card ${item.id === state.selectedHistoricalTermId ? "active" : ""}" data-historical-term="${item.id}" aria-pressed="${item.id === state.selectedHistoricalTermId}"><span class="historical-glyph-card-symbol">${item.glyphs}</span><span class="historical-glyph-card-title">${escapeHTML(L(item.title))}</span><span class="historical-glyph-card-reading">${escapeHTML(item.transliteration)}</span></button>`).join("") : `<p class="historical-empty-state">${isArabic ? "مفيش نتائج مطابقة. جرّب كلمة أو رمز تاني." : "No matching entries. Try another word or sign."}</p>`;
      });
    }

    if (state.writerMode === "phonetic") {
      updateNameWriterOutput();
      const nameInput = document.getElementById("hieroglyphNameInput");
      const cartoucheChk = document.getElementById("toggleCartoucheChk");
      nameInput.addEventListener("input", (e) => {
        state.writerNameInput = e.target.value;
        updateNameWriterOutput();
      });
      cartoucheChk.addEventListener("change", (e) => {
        state.writerUseCartouche = e.target.checked;
        updateNameWriterOutput();
      });
    }
  }
})();
