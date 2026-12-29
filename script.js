/* ====================================================================
   Genialys Peptide Serum — Sales-Optimized Landing Page
   JavaScript: cart, bundles, checkout, gallery, sticky CTA, UX
   ==================================================================== */

(function () {
    'use strict';

    /* ---------------- CONFIG ----------------
       БРОЯЧ ЗА ПРОМОЦИЯ: задай реалната крайна дата/час на промоцията
       в ISO формат, напр. '2027-01-15T23:59:59+02:00'. Докато е null
       (или датата е минала), броячът НЕ се показва. Никога не се
       рестартира сам — като изтече, изчезва. */
    const PROMO_ENDS_AT = '2026-12-29T13:29:51+02:00';

    const BUNDLES = {
        1: { id: 'genialys-1', name: 'Genialys Peptide Serum · 1 брой',    units: 1, price: 29.00, image: 'assets/product-main.webp' },
        2: { id: 'genialys-2', name: 'Genialys Peptide Serum · 2 броя',    units: 2, price: 49.00, image: 'assets/product-main.webp' },
        3: { id: 'genialys-3', name: 'Genialys Peptide Serum · 3 броя',    units: 3, price: 69.00, image: 'assets/product-main.webp' },
    };

    /* ---------------- STATE ----------------
       Each cart line: { id, name, units, price, image, count }
       - units  = bottles inside the bundle (1, 2, or 3)
       - price  = TOTAL bundle price (already discounted)
       - count  = how many times this bundle was added (default 1)
       Total bottles = sum(units * count)
       Total amount  = sum(price  * count)
    */
    const STATE = {
        cart: [],
        lastBundle: null,
    };

    /* ---------------- DOM HELPERS ---------------- */
    const $  = (sel, ctx = document) => ctx.querySelector(sel);
    const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
    const money = (n) => '€' + n.toFixed(2).replace('.', ',');
    const bottlesLabel = (n) => n === 1 ? '1 серум' : n + ' серума';

    /* ---------------- COOKIE CONSENT + GTM ----------------
       GTM се зарежда САМО след изрично съгласие. Изборът се пази
       в localStorage. Без съгласие не се изпращат analytics събития. */
    const CONSENT_KEY = 'genialys_cookie_consent';
    let gtmLoaded = false;
    function consentState() {
        try { return localStorage.getItem(CONSENT_KEY); } catch (_) { return null; }
    }
    function loadGtm() {
        if (gtmLoaded) return;
        gtmLoaded = true;
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
        const j = document.createElement('script');
        j.async = true;
        j.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-KGDXKTPC';
        document.head.appendChild(j);
    }
    function gtmPush(payload) {
        if (consentState() !== 'granted') return;
        loadGtm();
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({ ecommerce: null });
        window.dataLayer.push(payload);
    }

    /* ---------------- CRM ANALYTICS (anonymous, cookieless) ----------------
       Изпраща събития към /api/track за CRM таблото: разглеждане,
       добавяне в количката, начало на поръчка, покупка, източник
       (реклама/UTM/referrer). Без бисквитки и без лични данни. */
    const SID = (() => {
        try {
            let id = sessionStorage.getItem('genialys_sid');
            if (!id) { id = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('genialys_sid', id); }
            return id;
        } catch (_) { return 'anon'; }
    })();
    const SRC = (() => {
        try {
            const saved = sessionStorage.getItem('genialys_src');
            if (saved) return JSON.parse(saved);
        } catch (_) {}
        const q = new URLSearchParams(location.search);
        const src = {
            ref: document.referrer || '',
            source: q.get('utm_source') || '',
            medium: q.get('utm_medium') || '',
            campaign: q.get('utm_campaign') || '',
            ad: q.has('fbclid') ? 'facebook' : q.has('gclid') ? 'google' : q.has('ttclid') ? 'tiktok' : '',
        };
        try { sessionStorage.setItem('genialys_src', JSON.stringify(src)); } catch (_) {}
        return src;
    })();
    function track(type, extra) {
        try {
            const body = JSON.stringify(Object.assign(
                { type, sid: SID, page: location.pathname }, SRC, extra || {}));
            if (navigator.sendBeacon) {
                navigator.sendBeacon('/api/track', new Blob([body], { type: 'application/json' }));
            } else {
                fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
            }
        } catch (_) {}
    }

    function ecommerceItems() {
        return STATE.cart.map((i) => ({
            item_id: i.id, item_name: i.name, price: i.price, quantity: i.count,
        }));
    }
    function fireViewItem() {
        const b = BUNDLES[selectedBundle] || BUNDLES[2];
        gtmPush({ event: 'view_item', ecommerce: { currency: 'EUR', value: b.price,
            items: [{ item_id: b.id, item_name: b.name, price: b.price, quantity: 1 }] } });
    }
    function initConsent() {
        const state = consentState();
        if (state === 'granted') { loadGtm(); return; }
        if (state === 'denied') return;
        const bar = document.createElement('div');
        bar.className = 'cookie-consent';
        bar.setAttribute('role', 'dialog');
        bar.setAttribute('aria-label', 'Съгласие за бисквитки');
        bar.innerHTML = '<p>Използваме бисквитки за статистика (Google Tag Manager) само с ваше съгласие. ' +
            'Вижте <a href="/cookies">Политиката за бисквитки</a>.</p>' +
            '<div class="cookie-consent-actions">' +
            '<button type="button" class="btn btn-outline btn-small" id="consentDeny">Отказвам</button>' +
            '<button type="button" class="btn btn-primary btn-small" id="consentAccept">Приемам</button></div>';
        document.body.appendChild(bar);
        bar.querySelector('#consentAccept').addEventListener('click', () => {
            try { localStorage.setItem(CONSENT_KEY, 'granted'); } catch (_) {}
            bar.remove(); loadGtm(); fireViewItem();
        });
        bar.querySelector('#consentDeny').addEventListener('click', () => {
            try { localStorage.setItem(CONSENT_KEY, 'denied'); } catch (_) {}
            bar.remove();
        });
    }

    /* ============================================================
       GALLERY: hero thumbnail switching
       ============================================================ */
    function initGallery() {
        const main = $('#heroMainImg');
        const thumbs = $$('.thumb');
        thumbs.forEach((t) => {
            t.addEventListener('click', () => {
                thumbs.forEach((x) => x.classList.remove('active'));
                t.classList.add('active');
                main.style.opacity = '0';
                setTimeout(() => {
                    main.src = t.dataset.img;
                    main.style.opacity = '1';
                }, 180);
            });
        });
    }

    /* ============================================================
       CART: open / close / render / count
       — Bug fix: track cartOpen / checkoutOpen separately so closing
         one overlay does NOT restore body scroll while the other is
         still visible.
       ============================================================ */
    let cartOpen = false;
    let checkoutOpen = false;

    const lockScroll = () => { document.body.style.overflow = 'hidden'; };
    const maybeUnlockScroll = () => {
        if (!cartOpen && !checkoutOpen) {
            document.body.style.overflow = '';
        }
    };

    function openCart() {
        cartOpen = true;
        $('#cartDrawer').classList.add('is-open');
        $('#cartOverlay').classList.add('is-open');
        lockScroll();
    }

    function closeCart() {
        cartOpen = false;
        $('#cartDrawer').classList.remove('is-open');
        $('#cartOverlay').classList.remove('is-open');
        maybeUnlockScroll();
    }

    function addToCart(bundleId) {
        const b = BUNDLES[bundleId];
        if (!b) return;
        const existing = STATE.cart.find((i) => i.id === b.id);
        if (existing) {
            existing.count += 1; // increase line count (one more bundle of same type)
        } else {
            STATE.cart.push({ ...b, count: 1 });
        }
        renderCart();
        updateCartCount();
        toast(`✓ Добавено в количката: ${b.name}`);
        openCart();
        STATE.lastBundle = bundleId;
        track('add_to_cart', { value: b.price, bundle: b.name });
        gtmPush({ event: 'add_to_cart', ecommerce: { currency: 'EUR', value: b.price,
            items: [{ item_id: b.id, item_name: b.name, price: b.price, quantity: 1 }] } });
    }

    function removeFromCart(id) {
        STATE.cart = STATE.cart.filter((i) => i.id !== id);
        renderCart();
        updateCartCount();
    }

    // Total price = sum(price * count) — `price` is already the discounted bundle total
    function cartTotal() {
        return STATE.cart.reduce((sum, i) => sum + i.price * i.count, 0);
    }

    // Total bottles in cart = sum(units * count)
    function cartCount() {
        return STATE.cart.reduce((sum, i) => sum + i.units * i.count, 0);
    }

    function renderCart() {
        const body = $('#cartBody');
        const footer = $('#cartFooter');
        if (STATE.cart.length === 0) {
            body.innerHTML = '<p class="cart-empty">Количката ви е празна.</p>';
            footer.style.display = 'none';
            return;
        }
        footer.style.display = 'block';
        body.innerHTML = STATE.cart.map((i) => {
            const lineTotal = i.price * i.count;
            const bottles = i.units * i.count;
            const countLabel = i.count > 1 ? `${i.count} × ${i.name}` : i.name;
            return `
                <div class="cart-line" data-id="${i.id}">
                    <img src="${i.image}" alt="${escapeHtml(i.name)}">
                    <div class="cart-line-info">
                        <h4>${escapeHtml(countLabel)}</h4>
                        <small>${bottlesLabel(bottles)} общо · ${money(i.price)} / пакет</small>
                    </div>
                    <div class="cart-line-actions">
                        <span class="cart-line-price">${money(lineTotal)}</span>
                        <button class="cart-line-remove" data-remove="${i.id}">Премахни</button>
                    </div>
                </div>
            `;
        }).join('');

        // Wire remove buttons
        $$('.cart-line-remove', body).forEach((btn) => {
            btn.addEventListener('click', () => removeFromCart(btn.dataset.remove));
        });

        $('#cartTotal').textContent = money(cartTotal());
    }

    function updateCartCount() {
        const c = cartCount();
        const el = $('#cartCount');
        el.textContent = c;
        if (c > 0) el.classList.add('is-active');
        else el.classList.remove('is-active');
    }

    /* ============================================================
       CHECKOUT MODAL
       ============================================================ */
    function openCheckout() {
        if (STATE.cart.length === 0) {
            toast('Количката ви е празна. Изберете пакет.');
            return;
        }
        renderOrderSummary();
        const ts = $('#cf-form-ts'); if (ts) ts.value = String(Date.now());
        track('begin_checkout', { value: cartTotal() });
        gtmPush({ event: 'begin_checkout', ecommerce: { currency: 'EUR', value: cartTotal(), items: ecommerceItems() } });
        $('#checkoutModal').classList.add('is-open');
        $('#modalOverlay').classList.add('is-open');
        checkoutOpen = true;
        lockScroll();
        // Focus first field for accessibility
        setTimeout(() => $('#cf-name') && $('#cf-name').focus(), 120);
    }

    function closeCheckout() {
        checkoutOpen = false;
        $('#checkoutModal').classList.remove('is-open');
        $('#modalOverlay').classList.remove('is-open');
        maybeUnlockScroll();
    }

    function renderOrderSummary() {
        const summary = $('#orderSummary');
        if (!summary) return;
        let rows = STATE.cart.map((i) => {
            const lineTotal = i.price * i.count;
            const bottles = i.units * i.count;
            const label = i.count > 1
                ? `${i.count} × ${i.name} (${bottlesLabel(bottles)})`
                : `${i.name} (${bottlesLabel(bottles)})`;
            return `
                <div class="order-summary-row">
                    <span>${escapeHtml(label)}</span>
                    <span>${money(lineTotal)}</span>
                </div>
            `;
        }).join('');
        const totalBottles = STATE.cart.reduce((s, i) => s + i.units * i.count, 0);
        rows += `
            <div class="order-summary-row">
                <span>🚚 Доставка</span>
                <span>Безплатна</span>
            </div>
            <div class="order-summary-row">
                <span>📦 Общо серуми</span>
                <span>${totalBottles} бр.</span>
            </div>
            <div class="order-summary-row total">
                <span>Общо за плащане</span>
                <span>${money(cartTotal())}</span>
            </div>
        `;
        summary.innerHTML = rows;
    }

    /* ============================================================
       SERVER-VALIDATED PRODUCT CATALOG
       The Cloudflare Function uses the SAME catalog to recompute
       the total. Client prices are only used for display — the
       server is the source of truth. NEVER trust client totals.
       ============================================================ */
    const SERVER_CATALOG = {
        'genialys-1': { name: 'Genialys Peptide Serum · 1 брой', units: 1, price: 29.00 },
        'genialys-2': { name: 'Genialys Peptide Serum · 2 броя', units: 2, price: 49.00 },
        'genialys-3': { name: 'Genialys Peptide Serum · 3 броя', units: 3, price: 69.00 },
    };

    /* ============================================================
       SUBMIT CHECKOUT — POST to /api/order (Cloudflare Pages Function)
       ============================================================ */
    async function submitCheckout(e) {
        e.preventDefault();
        const form = e.target;
        const submitBtn = form.querySelector('button[type="submit"]');
        const formData = Object.fromEntries(new FormData(form).entries());
        const errorBox = $('#formError');
        const showError = (msg, fieldId) => {
            if (errorBox) { errorBox.textContent = msg; errorBox.hidden = false; }
            toast(msg, 5000);
            const f = fieldId && document.getElementById(fieldId);
            if (f) f.focus();
        };
        if (errorBox) errorBox.hidden = true;
        const name = (formData.name || '').trim();
        const phone = (formData.phone || '').trim();
        const email = (formData.email || '').trim();
        const city = (formData.city || '').trim();
        const address = (formData.address || '').trim();
        if (name.length < 2) { showError('Моля, попълнете име и фамилия.', 'cf-name'); return; }
        if (!/^\+?[\d\s\-()]{6,20}$/.test(phone) || phone.replace(/\D/g, '').length < 9) {
            showError('Моля, въведете валиден телефонен номер.', 'cf-phone'); return;
        }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
            showError('Моля, въведете валиден имейл или оставете полето празно.', 'cf-email'); return;
        }
        if (city.length < 2) { showError('Моля, попълнете град.', 'cf-city'); return; }
        if (!formData.courier) { showError('Моля, изберете куриер и начин на доставка.', 'cf-courier'); return; }
        if (address.length < 5) {
            showError(formData.courier.endsWith('-address')
                ? 'Моля, попълнете пълен адрес за доставка.'
                : 'Моля, посочете офиса на куриера (име/номер и адрес).', 'cf-address'); return;
        }
        if (!formData.payment) { showError('Моля, изберете начин на плащане.', 'cf-payment'); return; }
        if (!formData.consent) { showError('Моля, потвърдете съгласието с Общите условия и Политиката за поверителност.', 'cf-consent'); return; }

        // Validate cart is not empty
        if (STATE.cart.length === 0) {
            toast('Количката е празна.');
            return;
        }

        // Build the order payload — client sends only the bundle IDs + counts.
        // The server recomputes prices from its own catalog to prevent tampering.
        const items = STATE.cart.map((i) => ({
            id: i.id,        // e.g. "genialys-2"
            count: i.count,  // how many of this bundle
        }));

        const payload = {
            items,
            customer: {
                name: name.slice(0, 80),
                phone: phone.slice(0, 30),
                email: email.slice(0, 120),
                city: city.slice(0, 60),
                address: address.slice(0, 200),
                courier: formData.courier || '',
                payment: formData.payment || '',
                notes: (formData.notes || '').slice(0, 400),
            },
            website: formData.hpCheck || '',
            formTs: parseInt(formData.formTs, 10) || 0,
            consent: true,
        };

        // Disable button + show loading state
        const originalBtnText = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="btn-spinner"></span> Изпращане...';

        try {
            const ctrl = new AbortController();
            const timeoutId = setTimeout(() => ctrl.abort(), 15000);
            let res;
            try {
                res = await fetch('/api/order', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                    signal: ctrl.signal,
                });
            } finally { clearTimeout(timeoutId); }

            let data;
            const contentType = res.headers.get('content-type') || '';
            if (contentType.includes('application/json')) {
                data = await res.json();
            } else {
                const text = await res.text();
                throw new Error(text || 'Сървърът върна невалиден отговор');
            }

            if (!res.ok) {
                throw new Error(data.error || `Грешка ${res.status}`);
            }

            // Success — server accepted the order
            track('purchase', { value: data.total });
            gtmPush({ event: 'purchase', ecommerce: { transaction_id: data.ref, currency: 'EUR',
                value: data.total, shipping: 0, items: ecommerceItems() } });
            closeCheckout();
            STATE.cart = [];
            renderCart();
            updateCartCount();
            form.reset();

            // Keep a local copy for the user's reference
            try {
                const all = JSON.parse(localStorage.getItem('genialys_orders') || '[]');
                const cutoff = Date.now() - 90 * 24 * 3600 * 1000;
                const kept = all.filter((o) => !o.placedAt || Date.parse(o.placedAt) > cutoff);
                kept.push({
                    ref: data.ref,
                    placedAt: new Date().toISOString(),
                    status: 'sent',
                    serverTotal: data.total,
                });
                all.length = 0; all.push(...kept);
                localStorage.setItem('genialys_orders', JSON.stringify(all));
            } catch (_) {}

            toast(`✓ Поръчката е приета! Референция: ${data.ref}. Ще се свържем с вас за потвърждение.`, 7000);

        } catch (err) {
            console.error('Order submission failed:', err);
            const msg = err && err.name === 'AbortError'
                ? 'Връзката отне твърде дълго. Моля, опитайте отново или се обадете на 0876 966 886.'
                : (err.message || 'Възникна грешка. Моля, опитайте отново или се обадете на 0876 966 886.');
            if (errorBox) { errorBox.textContent = msg; errorBox.hidden = false; }
            toast('✗ ' + msg, 6000);
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalBtnText;
        }
    }

    /* ============================================================
       TOAST
       ============================================================ */
    let toastTimer = null;
    function toast(message, duration = 3500) {
        const el = $('#toast');
        if (!el) return;
        el.textContent = message;
        el.classList.add('is-visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('is-visible'), duration);
    }

    /* ============================================================
       STICKY MOBILE CTA — with no-JS fallback removal
       ============================================================ */
    function initStickyCta() {
        const cta = $('#stickyCta');
        const bundlesSection = $('#bundles');
        if (!cta || !bundlesSection) return;
        // Remove the no-JS fallback class so JS-controlled visibility takes over.
        cta.classList.remove('no-js-fallback');
        if (!('IntersectionObserver' in window)) {
            // Old browser — keep sticky CTA always visible on mobile.
            cta.classList.add('no-js-fallback');
            return;
        }
        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) cta.classList.remove('is-visible');
                    else if (entry.boundingClientRect.top < 0) cta.classList.add('is-visible');
                });
            },
            { threshold: 0.05 }
        );
        observer.observe(bundlesSection);
    }

    /* ============================================================
       SCROLL FADE-IN: reveal-on-scroll (progressive enhancement)
       Only hide elements once JS is confirmed to be running.
       If JS fails or IntersectionObserver is unavailable,
       elements remain visible (no broken UX).
       ============================================================ */
    function initReveal() {
        // Mark body so CSS knows JS is enabled (used for progressive enhancement)
        document.body.classList.add('js-ready');

        // Bail out if IntersectionObserver isn't supported — keep everything visible.
        if (!('IntersectionObserver' in window)) return;

        const items = $$(
            '.benefit-card, .step-card, .testimonial-card, .bundle-card, .info-card, .faq-item, .ing-item, .ing-stat'
        );
        if (items.length === 0) return;

        const io = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('is-revealed');
                        io.unobserve(entry.target);
                    }
                });
            },
            { threshold: 0.05, rootMargin: '0px 0px -40px 0px' }
        );
        items.forEach((el) => io.observe(el));

        // Safety net: if any item is still pending after 1500ms (e.g., user hasn't scrolled),
        // reveal everything so nothing stays hidden.
        setTimeout(() => {
            items.forEach((el) => el.classList.add('is-revealed'));
        }, 1500);
    }

    /* ============================================================
       HEADER shadow on scroll
       ============================================================ */
    function initHeaderShadow() {
        const header = $('#header');
        let last = window.scrollY;
        function onScroll() {
            const y = window.scrollY;
            if (y > 8) header.style.boxShadow = '0 4px 16px rgba(26, 22, 17, 0.08)';
            else header.style.boxShadow = 'none';
            last = y;
        }
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
    }

    /* ============================================================
       SCROLL PROGRESS BAR (top of page)
       ============================================================ */
    function initScrollProgress() {
        const bar = $('#scrollProgress');
        if (!bar) return;
        function onScroll() {
            const scrollTop = window.scrollY;
            const docHeight = document.documentElement.scrollHeight - window.innerHeight;
            const pct = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
            bar.style.width = pct + '%';
        }
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
    }

    /* ============================================================
       HERO BUNDLE SELECTOR — interactive radio-style cards
       Lets users pick bundle directly in hero (no scroll needed)
       ============================================================ */
    let selectedBundle = '2'; // default: most popular (matches HTML pre-selected)

    function initBundleSelector() {
        const options = $$('.bs-option');
        const heroTotal = $('#heroTotal');
        const heroBuyBtn = $('#heroBuyBtn');
        if (options.length === 0 || !heroTotal) return;

        // Sync the displayed total on load
        updateHeroTotal();

        options.forEach((opt) => {
            opt.addEventListener('click', () => {
                options.forEach((o) => {
                    o.classList.remove('is-selected');
                    o.setAttribute('aria-checked', 'false');
                });
                opt.classList.add('is-selected');
                opt.setAttribute('aria-checked', 'true');
                selectedBundle = opt.dataset.bundle;
                updateHeroTotal();
            });
        });

        if (heroBuyBtn) {
            heroBuyBtn.addEventListener('click', () => {
                addToCart(selectedBundle);
            });
        }
    }

    function updateHeroTotal() {
        const heroTotal = $('#heroTotal');
        if (!heroTotal) return;
        const b = BUNDLES[selectedBundle];
        if (!b) return;
        heroTotal.textContent = money(b.price);
        // Subtle pulse animation on change
        heroTotal.style.color = 'var(--color-accent-deep)';
        setTimeout(() => { heroTotal.style.color = ''; }, 600);
    }

    /* ============================================================
       SMOOTH SCROLL for hash links + close cart on nav
       ============================================================ */
    function initSmoothScroll() {
        $$('a[href^="#"]').forEach((a) => {
            a.addEventListener('click', (e) => {
                const id = a.getAttribute('href');
                if (id.length > 1) {
                    const target = document.querySelector(id);
                    if (target) {
                        e.preventDefault();
                        const top = target.getBoundingClientRect().top + window.scrollY - 70;
                        window.scrollTo({ top, behavior: 'smooth' });
                    }
                }
            });
        });
    }

    /* ============================================================
       UTIL: escape HTML
       ============================================================ */
    function escapeHtml(s) {
        if (s === null || s === undefined) return '';
        return String(s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /* ============================================================
       INIT
       ============================================================ */
    function initCourierField() {
        const select = $('#cf-courier');
        const label = $('#cf-address-label');
        const input = $('#cf-address');
        const help = $('#cf-address-help');
        if (!select || !label || !input) return;
        const update = () => {
            const v = select.value;
            if (v === 'econt' || v === 'speedy') {
                const name = v === 'econt' ? 'Еконт' : 'Спиди';
                label.textContent = 'Офис на ' + name + ' *';
                input.placeholder = 'Напр. офис ' + name + ' — име/номер и адрес на офиса';
                if (help) help.textContent = 'Посочете кой офис на ' + name + ' ви е удобен. Ако не знаете точния адрес, напишете квартала/улицата и ще уточним по телефона.';
            } else {
                label.textContent = 'Адрес за доставка *';
                input.placeholder = 'ул. ... № ... ет. ... ап. ...';
                if (help) help.textContent = 'Попълнете адреса, на който куриерът да достави пратката.';
            }
        };
        select.addEventListener('change', update);
        update();
    }

    /* ---------------- БРОЯЧ (само с реална крайна дата) ---------------- */
    function initCountdown() {
        const block = $('#urgencyBlock');
        if (!block || !PROMO_ENDS_AT) return;
        const end = new Date(PROMO_ENDS_AT).getTime();
        if (isNaN(end) || end <= Date.now()) return; // минала дата — не се показва
        const hEl = $('#cd-h'), mEl = $('#cd-m'), sEl = $('#cd-s');
        if (!hEl || !mEl || !sEl) return;
        const pad = (n) => String(n).padStart(2, '0');
        function tick() {
            const left = end - Date.now();
            if (left <= 0) { block.hidden = true; clearInterval(timer); return; }
            const totalSec = Math.floor(left / 1000);
            hEl.textContent = pad(Math.floor(totalSec / 3600));
            mEl.textContent = pad(Math.floor((totalSec % 3600) / 60));
            sEl.textContent = pad(totalSec % 60);
        }
        block.hidden = false;
        tick();
        const timer = setInterval(tick, 1000);
    }

    /* ---------------- РЕАЛНИ ПОРЪЧКИ: „поръчки днес“ + известия ----------------
       Данните идват от /api/recent-orders (анонимно: град, брой серуми, време).
       Без реални поръчки нищо не се показва. */
    function relativeTimeBg(iso) {
        const diffMs = Date.now() - new Date(iso).getTime();
        const mins = Math.floor(diffMs / 60000);
        if (mins < 1) return 'току-що';
        if (mins < 60) return mins === 1 ? 'преди 1 минута' : `преди ${mins} минути`;
        const hours = Math.floor(mins / 60);
        if (hours < 24) return hours === 1 ? 'преди 1 час' : `преди ${hours} часа`;
        const days = Math.floor(hours / 24);
        return days === 1 ? 'преди 1 ден' : `преди ${days} дни`;
    }

    function initRecentOrders() {
        const popup = $('#liveActivity');
        const todayBlock = $('#ordersTodayBlock');
        if (!popup && !todayBlock) return;
        let dismissed = false;
        try { dismissed = sessionStorage.getItem('genialys_la_dismissed') === '1'; } catch (_) {}

        fetch('/api/recent-orders', { headers: { 'Accept': 'application/json' } })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (!data || !data.ok) return;

                if (Number.isInteger(data.stockLeft)) {
                    const sc = $('#stockCount');
                    if (sc) sc.textContent = data.stockLeft;
                    const fill = $('#stockBarFill');
                    if (fill) fill.style.width = Math.min(100, data.stockLeft / 25 * 100) + '%';
                }
                // „Поръчки днес“ — само с реално число > 0
                if (todayBlock && Number.isInteger(data.ordersToday) && data.ordersToday > 0) {
                    $('#ordersToday').textContent = data.ordersToday;
                    const wrap = $('#ordersTodayWrap');
                    if (wrap) wrap.hidden = false;
                    todayBlock.hidden = false;
                }

                const orders = Array.isArray(data.orders) ? data.orders : [];
                if (!popup || dismissed || orders.length === 0) return;

                const cityEl = $('#laCity'), bundleEl = $('#laBundle'), timeEl = $('#laTime');
                const closeBtn = $('#laClose');
                if (!cityEl || !bundleEl || !timeEl) return;

                let idx = 0, showTimer = null, hideTimer = null, stopped = false;
                function stop() {
                    stopped = true;
                    clearTimeout(showTimer); clearTimeout(hideTimer);
                    popup.classList.remove('is-visible');
                    popup.hidden = true;
                }
                if (closeBtn) closeBtn.addEventListener('click', () => {
                    try { sessionStorage.setItem('genialys_la_dismissed', '1'); } catch (_) {}
                    stop();
                });

                function showNext() {
                    if (stopped || idx >= orders.length) return; // всяка поръчка — веднъж
                    // Не пречи, докато количката или checkout-ът са отворени
                    if ($('#cartDrawer.is-open') || $('#checkoutModal.is-open')) {
                        showTimer = setTimeout(showNext, 8000);
                        return;
                    }
                    const o = orders[idx++];
                    cityEl.textContent = o.city;
                    bundleEl.textContent = bottlesLabel(o.bottles);
                    timeEl.textContent = relativeTimeBg(o.placedAt);
                    popup.hidden = false;
                    // Малка пауза, за да тръгне CSS преходът от скрито състояние
                    requestAnimationFrame(() => requestAnimationFrame(() => {
                        if (!stopped) popup.classList.add('is-visible');
                    }));
                    hideTimer = setTimeout(() => {
                        popup.classList.remove('is-visible');
                        if (idx < orders.length && !stopped) {
                            showTimer = setTimeout(showNext, 20000);
                        }
                    }, 5500);
                }
                showTimer = setTimeout(showNext, 6000);
            })
            .catch(() => { /* без данни — нищо не се показва */ });
    }

    function init() {
        initConsent();
        track('pageview');
        track('view_item');
        setInterval(() => { if (!document.hidden) track('heartbeat'); }, 30000);
        initCountdown();
        initRecentOrders();
        initGallery();
        initSmoothScroll();
        initHeaderShadow();
        initScrollProgress();
        initStickyCta();
        initReveal();
        initBundleSelector();
        initCourierField();
        if ($('#heroMainImg')) fireViewItem();

        // Cart open/close (elements exist only on the home page)
        const on = (sel, ev, fn) => { const el = $(sel); if (el) el.addEventListener(ev, fn); };
        on('#cartBtn', 'click', openCart);
        on('#cartClose', 'click', closeCart);
        on('#cartOverlay', 'click', closeCart);
        on('#modalClose', 'click', closeCheckout);
        on('#modalOverlay', 'click', closeCheckout);
        on('#checkoutBtn', 'click', openCheckout);
        on('#checkoutForm', 'submit', submitCheckout);

        // Bundle add-to-cart (the detailed comparison section further down)
        $$('.bundle-add').forEach((btn) => {
            btn.addEventListener('click', () => addToCart(btn.dataset.bundle));
        });

        // ESC closes modals
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                closeCart();
                closeCheckout();
            }
        });

        // Initial render (home page only)
        if ($('#cartBody')) { renderCart(); updateCartCount(); }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
