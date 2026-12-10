document.addEventListener("DOMContentLoaded", () => {
    // عناصر الصفحة
    const switchModeBtn = document.getElementById("switchModeBtn");
    const switchPrompt = document.getElementById("switchPrompt");
    const formTitle = document.getElementById("formTitle");
    const formSubtitle = document.getElementById("formSubtitle");
    const registerFields = document.querySelectorAll(".register-only");
    const submitBtn = document.getElementById("submitBtn");

    const authForm = document.getElementById("authForm");
    const formMessage = document.getElementById("formMessage");

    const togglePassBtn = document.getElementById("togglePass");
    const passwordInput = document.getElementById("password");

    const googleBtn = document.getElementById("googleBtn");
    const langBtns = document.querySelectorAll(".lang-btn");

    const forgotBtn = document.getElementById("forgotBtn");
    const forgotForm = document.getElementById("forgotForm");
    const backToLoginBtn = document.getElementById("backToLoginBtn");

    const resetMessage = document.getElementById("resetMessage");
    const resetSubmitBtn = document.getElementById("resetSubmitBtn");

    const dividerEl = document.querySelector(".divider");
    const switchAuthText = document.querySelector(".switch-auth-text");
    const forgotRow = document.getElementById("forgotRow");

    // الحالة الحالية للصفحة
    let currentMode = "login";
    let currentLang = localStorage.getItem("horus_eye_lang") === "en"
        ? "en"
        : "ar";

    // الترجمات
    const translations = {
        ar: {
            logoText: "عين حورس",

            loginTitle: "تسجيل الدخول",
            loginSubtitle: "مرحباً بعودتك إلى رحلة استكشاف الحضارة المصرية",

            registerTitle: "إنشاء حساب جديد",
            registerSubtitle: "انضم إلى منصة عين حورس وابدأ في ترجمة النقوش",

            labelUser: "اسم المستخدم",
            labelEmail: "البريد الإلكتروني",
            labelPass: "كلمة المرور",
            forgotPass: "نسيت كلمة المرور؟",
            labelConfirmPass: "تأكيد كلمة المرور",

            labelRole: "الصفة",
            roleTourist: "سائح / مستكشف",
            roleResearcher: "باحث أكاديمي / طالب",

            btnLogin: "تسجيل الدخول",
            btnRegister: "إنشاء الحساب",

            orText: "أو",
            googleBtn: "المتابعة باستخدام Google",

            noAccount: "ليس لديك حساب؟",
            createAccountLink: "إنشاء حساب جديد",

            hasAccount: "لديك حساب بالفعل؟",
            loginAccountLink: "تسجيل الدخول",

            forgotTitle: "استعادة كلمة المرور",
            forgotSubtitle: "أدخل بريدك الإلكتروني وسنرسل لك رابطاً لإعادة تعيين كلمة المرور",

            btnSendReset: "إرسال رابط الاستعادة",
            backToLogin: "← العودة لتسجيل الدخول",

            disclaimer: "أداة تعليمية مساعدة؛ لا تغني عن قراءة المتخصصين.",

            eyebrow: "تراث عريق. آفاق جديدة",
            headline: "اقترب من حضارةٍ<br>لا يزال صوتها حيّاً.",
            lead: "استكشف الهيروغليفية بمساعدة الذكاء الاصطناعي، واكتشف حكايات مصر القديمة في مساحة واحدة للتعلّم والتأمّل.",

            feat1: "من الصورة إلى المعنى",
            feat2: "حكايات وآلهة وأساطير",

            visualTitle: "لكل نقش حكاية تستحق أن تُقرأ.",
            footer1: "للاستكشاف والتعلّم، والتوثيق الأكاديمي",

            // رسائل الوضع التجريبي
            demoLogin: "الواجهة جاهزة. سيتم تفعيل تسجيل الدخول الحقيقي بعد ربط الخادم.",
            demoRegister: "تم التحقق من البيانات. إنشاء الحساب سيُفعّل بعد ربط الخادم.",
            demoReset: "تم التحقق من البريد. إرسال رابط الاستعادة سيُفعّل بعد ربط الخادم.",
            googleUnavailable: "تسجيل الدخول باستخدام Google غير متاح حالياً، وسيُفعّل بعد إعداد الربط.",
            backHome: "الرئيسية",
        
        },

        en: {
            logoText: "Horus Eye",

            loginTitle: "Sign In",
            loginSubtitle: "Welcome back to your journey exploring ancient Egypt",

            registerTitle: "Create New Account",
            registerSubtitle: "Join Horus Eye and start translating inscriptions",

            labelUser: "Username",
            labelEmail: "Email Address",
            labelPass: "Password",
            forgotPass: "Forgot password?",
            labelConfirmPass: "Confirm Password",

            labelRole: "Role",
            roleTourist: "Tourist / Explorer",
            roleResearcher: "Academic Researcher / Student",

            btnLogin: "Sign In",
            btnRegister: "Create Account",

            orText: "OR",
            googleBtn: "Continue with Google",

            noAccount: "Don't have an account?",
            createAccountLink: "Create new account",

            hasAccount: "Already have an account?",
            loginAccountLink: "Sign In",

            forgotTitle: "Reset Password",
            forgotSubtitle: "Enter your email and we'll send you a password reset link",

            btnSendReset: "Send Reset Link",
            backToLogin: "← Back to Sign In",

            disclaimer: "An educational assistive tool; does not replace specialist readings.",

            eyebrow: "ANCIENT HERITAGE. NEW HORIZONS",
            headline: "Get closer to a civilization<br>whose voice is still alive.",
            lead: "Explore hieroglyphics powered by AI, and uncover the stories of ancient Egypt in one space for learning and reflection.",

            feat1: "From Image to Meaning",
            feat2: "Stories, Gods & Myths",

            visualTitle: "Every inscription has a story worth reading.",
            footer1: "For exploration, learning, and academic documentation",

            // Demo messages
            demoLogin: "The interface is ready. Real sign-in will be enabled after backend integration.",
            demoRegister: "Your details passed validation. Account creation will be enabled after backend integration.",
            demoReset: "The email format is valid. Sending a reset link will be enabled after backend integration.",
            googleUnavailable: "Google sign-in is not available yet. It will be enabled after OAuth setup.",
            backHome: "Home"
        }
    };

    // تغيير النص
    function setText(element, text) {
        if (element) {
            element.textContent = text;
        }
    }

    // تغيير اللغة
    function applyLoginLanguage(lang) {
        currentLang = lang;

        localStorage.setItem("horus_eye_lang", lang);

        document.documentElement.lang = lang;
        document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";

        langBtns.forEach(button => {
            const isTarget = button.dataset.lang === lang;

            button.classList.toggle("active", isTarget);
            button.setAttribute("aria-pressed", String(isTarget));
        });

        document.querySelectorAll("[data-i18n]").forEach(element => {
            const key = element.dataset.i18n;

            if (translations[lang][key]) {
                if (key === "headline") {
                    element.innerHTML = translations[lang][key];
                } else {
                    element.textContent = translations[lang][key];
                }
            }
        });

        updateFormUI();
    }

    // تحديث شكل الفورم حسب الوضع الحالي
    function updateFormUI() {
        const t = translations[currentLang];

        showMessage(formMessage, "", "");
        showMessage(resetMessage, "", "");

        // وضع استعادة كلمة المرور
        if (currentMode === "forgot") {
            if (authForm) authForm.classList.add("hidden");
            if (dividerEl) dividerEl.classList.add("hidden");
            if (googleBtn) googleBtn.classList.add("hidden");
            if (switchAuthText) switchAuthText.classList.add("hidden");

            if (forgotForm) forgotForm.classList.remove("hidden");

            setText(formTitle, t.forgotTitle);
            setText(formSubtitle, t.forgotSubtitle);
            setText(resetSubmitBtn, t.btnSendReset);
            setText(backToLoginBtn, t.backToLogin);

            return;
        }

        // إظهار الفورم الأساسي
        if (forgotForm) forgotForm.classList.add("hidden");
        if (authForm) authForm.classList.remove("hidden");
        if (dividerEl) dividerEl.classList.remove("hidden");
        if (googleBtn) googleBtn.classList.remove("hidden");
        if (switchAuthText) switchAuthText.classList.remove("hidden");

        // تغيير autocomplete حسب الوضع
        if (passwordInput) {
            passwordInput.setAttribute(
                "autocomplete",
                currentMode === "register"
                    ? "new-password"
                    : "current-password"
            );
        }

        // وضع إنشاء الحساب
        if (currentMode === "register") {
            registerFields.forEach(element => {
                element.classList.remove("hidden");
            });

            if (forgotRow) {
                forgotRow.classList.add("hidden");
            }

            setText(formTitle, t.registerTitle);
            setText(formSubtitle, t.registerSubtitle);
            setText(submitBtn, t.btnRegister);
            setText(switchPrompt, t.hasAccount);
            setText(switchModeBtn, t.loginAccountLink);
        }

        // وضع تسجيل الدخول
        else {
            registerFields.forEach(element => {
                element.classList.add("hidden");
            });

            if (forgotRow) {
                forgotRow.classList.remove("hidden");
            }

            setText(formTitle, t.loginTitle);
            setText(formSubtitle, t.loginSubtitle);
            setText(submitBtn, t.btnLogin);
            setText(switchPrompt, t.noAccount);
            setText(switchModeBtn, t.createAccountLink);
        }
    }

    // التبديل بين تسجيل الدخول وإنشاء الحساب
    if (switchModeBtn) {
        switchModeBtn.addEventListener("click", () => {
            currentMode = currentMode === "login"
                ? "register"
                : "login";

            if (passwordInput) {
                passwordInput.value = "";
            }

            const confirmInput = document.getElementById("confirmPassword");

            if (confirmInput) {
                confirmInput.value = "";
            }

            updateFormUI();
        });
    }

    // فتح استعادة كلمة المرور
    if (forgotBtn) {
        forgotBtn.addEventListener("click", () => {
            currentMode = "forgot";
            updateFormUI();
        });
    }

    // العودة لتسجيل الدخول
    if (backToLoginBtn) {
        backToLoginBtn.addEventListener("click", () => {
            currentMode = "login";
            updateFormUI();
        });
    }

    // إظهار وإخفاء كلمة المرور
    if (togglePassBtn && passwordInput) {
        togglePassBtn.addEventListener("click", () => {
            const isPass = passwordInput.type === "password";

            passwordInput.type = isPass ? "text" : "password";

            togglePassBtn.classList.toggle("is-visible", isPass);
        });
    }

    // إظهار وإخفاء تأكيد كلمة المرور
    const toggleConfirmPassBtn = document.getElementById("toggleConfirmPass");
    const confirmPasswordInput = document.getElementById("confirmPassword");

    if (toggleConfirmPassBtn && confirmPasswordInput) {
        toggleConfirmPassBtn.addEventListener("click", () => {
            const isPass = confirmPasswordInput.type === "password";

            confirmPasswordInput.type = isPass ? "text" : "password";

            toggleConfirmPassBtn.classList.toggle("is-visible", isPass);
        });
    }

    // تغيير اللغة
    langBtns.forEach(button => {
        button.addEventListener("click", () => {
            applyLoginLanguage(button.dataset.lang);
        });
    });

    // تطبيق اللغة المحفوظة عند فتح الصفحة
    applyLoginLanguage(currentLang);

    if (passwordInput) {
        passwordInput.value = "";
    }

    // التحقق من تسجيل الدخول وإنشاء الحساب
    if (authForm) {
        authForm.addEventListener("submit", (event) => {
            event.preventDefault();

            const email = document.getElementById("email")?.value.trim() || "";
            const password = passwordInput?.value || "";
            const username = document.getElementById("username")?.value.trim() || "";
            const confirmPassword = document.getElementById("confirmPassword")?.value || "";

            showMessage(formMessage, "", "");

            // التحقق من البريد الإلكتروني
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

            if (!emailRegex.test(email)) {
                showMessage(
                    formMessage,
                    currentLang === "ar"
                        ? "يرجى إدخال بريد إلكتروني صحيح."
                        : "Please enter a valid email address.",
                    "error"
                );

                document.getElementById("email")?.focus();
                return;
            }

            // التحقق من طول كلمة المرور
            if (password.length < 6) {
                showMessage(
                    formMessage,
                    currentLang === "ar"
                        ? "كلمة المرور يجب أن تكون 6 أحرف على الأقل."
                        : "Password must be at least 6 characters.",
                    "error"
                );

                passwordInput?.focus();
                return;
            }

            // التحقق من بيانات إنشاء الحساب
            if (currentMode === "register") {

                if (username.length < 3) {
                    showMessage(
                        formMessage,
                        currentLang === "ar"
                            ? "اسم المستخدم يجب أن يتكون من 3 أحرف على الأقل."
                            : "Username must be at least 3 characters.",
                        "error"
                    );

                    document.getElementById("username")?.focus();
                    return;
                }

                if (password !== confirmPassword) {
                    showMessage(
                        formMessage,
                        currentLang === "ar"
                            ? "كلمتا المرور غير متطابقتين."
                            : "Passwords do not match.",
                        "error"
                    );

                    document.getElementById("confirmPassword")?.focus();
                    return;
                }

                // لا يتم إنشاء حساب حقيقي قبل ربط Backend
                showMessage(
                    formMessage,
                    translations[currentLang].demoRegister,
                    "info"
                );

                return;
            }

            // تسجيل الدخول تجريبي فقط
            // لا يتم تخزين بيانات المستخدم ولا يحدث Redirect
            showMessage(
                formMessage,
                translations[currentLang].demoLogin,
                "info"
            );
        });
    }

    // استعادة كلمة المرور
    if (forgotForm) {
        forgotForm.addEventListener("submit", (event) => {
            event.preventDefault();

            const resetEmail = document.getElementById("resetEmail")?.value.trim() || "";

            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

            showMessage(resetMessage, "", "");

            if (!emailRegex.test(resetEmail)) {
                showMessage(
                    resetMessage,
                    currentLang === "ar"
                        ? "يرجى إدخال بريد إلكتروني صحيح."
                        : "Please enter a valid email address.",
                    "error"
                );

                document.getElementById("resetEmail")?.focus();
                return;
            }

            // لن يتم إرسال بريد فعلي قبل تجهيز Backend
            showMessage(
                resetMessage,
                translations[currentLang].demoReset,
                "info"
            );
        });
    }

    // Google OAuth غير مفعل حالياً
    if (googleBtn) {
        googleBtn.addEventListener("click", () => {
            showMessage(
                formMessage,
                translations[currentLang].googleUnavailable,
                "info"
            );
        });
    }

    // عرض الرسائل
    function showMessage(element, message, type) {
        if (!element) return;

        element.textContent = message;
        element.className = type
            ? `form-message ${type}`
            : "form-message";
    }
});