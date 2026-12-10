class NavHeader extends HTMLElement {
    constructor() {
        super();
    }

    connectedCallback() {
        // Retire browser-only demo login markers; not related to the staff CRM.
        try {
            sessionStorage.removeItem('dashboardAccess');
            sessionStorage.removeItem('userName');
            localStorage.removeItem('dtb_auth_user');
        } catch (error) {
            // Storage may be disabled; public navigation must still render.
        }

        const currentPath = window.location.pathname.replace(/\/+$/, '').replace(/\.html$/, '');
        const prefix = '/';
        const matchesPage = page => page === 'index'
            ? currentPath === '' || currentPath === '/index'
            : currentPath === '/' + page;
        const matchesSection = page => matchesPage(page) || (page !== 'index' && currentPath.startsWith('/' + page + '/'));
        const getActiveClass = page => matchesSection(page) ? 'text-white border-b-2 border-blue-500' : '';
        const getAriaCurrent = page => matchesPage(page) ? ' aria-current="page"' : '';
        const mobileLinks = [
            ['index', '/', 'fa-house', 'Home', 'Start here'],
            ['services', '/services', 'fa-layer-group', 'Services', 'Find the right help'],
            ['projects', '/projects', 'fa-briefcase', 'Our work', 'Explore our projects'],
            ['about', '/about', 'fa-circle-info', 'About us', 'Meet DTB'],
            ['contact', '/contact', 'fa-envelope', 'Contact', 'Get in touch']
        ];
        const focusStyle = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400';
        const mobileRow = ([page, href, icon, label, subtitle]) => `
            <a href="${href}" class="group flex items-center gap-3 min-h-[52px] rounded-xl px-3 py-2 transition-colors motion-reduce:transition-none ${focusStyle} ${matchesSection(page) ? 'bg-blue-500/10 border border-blue-400/30 text-white' : 'border border-transparent text-slate-200 hover:bg-slate-800/80'}"${getAriaCurrent(page)}>
                <span class="shrink-0 flex items-center justify-center h-9 w-9 rounded-lg bg-slate-800 text-blue-300" aria-hidden="true"><i class="fas ${icon} text-sm"></i></span>
                <span class="flex-1 min-w-0"><span class="block font-semibold text-sm leading-tight">${label}</span><span class="block text-xs text-slate-400 mt-0.5 leading-tight">${subtitle}</span></span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="shrink-0 text-slate-400" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
            </a>`;
        this.innerHTML = `
            <a href="#main-content" class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-blue-600 focus:text-white focus:text-sm focus:font-medium focus:outline-none">Skip to main content</a>
            <nav class="fixed top-0 left-0 right-0 z-50 bg-slate-900/60 backdrop-blur-md border-b border-slate-800/60 shadow-[0_1px_0_0_rgba(255,255,255,0.03)]" aria-label="Primary">
                <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div class="flex items-center justify-between h-16">
                        <!-- Logo -->
                        <div class="flex-shrink-0">
                            <a href="${prefix}" class="group inline-flex items-center space-x-2.5" aria-label="DTB Technologies — Home">
                                <img src="/assets/brand/dtb-geometric-preview.svg" alt="" width="40" height="40" class="h-10 w-10 rounded-xl object-contain border border-blue-400/20">
                                <span class="text-white font-semibold text-sm sm:text-lg tracking-tight">DTB Technologies</span>
                            </a>
                        </div>
                        
                        <!-- Navigation Links -->
                        <div class="hidden md:flex items-center space-x-2">
                            <a href="${prefix}services" class="px-3 py-2 min-h-[44px] inline-flex items-center text-slate-300 hover:text-white border-b-2 border-transparent transition-colors ${getActiveClass('services')}"${getAriaCurrent('services')}>Services</a>
                            <a href="${prefix}projects" class="px-3 py-2 min-h-[44px] inline-flex items-center text-slate-300 hover:text-white border-b-2 border-transparent transition-colors ${getActiveClass('projects')}"${getAriaCurrent('projects')}>Our Work</a>
                            <a href="${prefix}about" class="px-3 py-2 min-h-[44px] inline-flex items-center text-slate-300 hover:text-white border-b-2 border-transparent transition-colors ${getActiveClass('about')}"${getAriaCurrent('about')}>About</a>
                            <a href="${prefix}contact" class="px-3 py-2 min-h-[44px] inline-flex items-center text-slate-300 hover:text-white border-b-2 border-transparent transition-colors ${getActiveClass('contact')}"${getAriaCurrent('contact')}>Contact</a>
                            <a href="${prefix}estimate" class="ml-3 px-4 py-2 min-h-[44px] inline-flex items-center rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400" ${getAriaCurrent('estimate')}>SmartQuote <i class="fas fa-arrow-right ml-2 text-xs" aria-hidden="true"></i></a>
                        </div>

                        <!-- Mobile navigation disclosure -->
                        <button type="button" class="group md:hidden inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-700/80 bg-slate-900 text-slate-200 hover:border-blue-400/50 hover:text-white aria-expanded:border-blue-400/50 aria-expanded:bg-blue-500/10 transition-colors motion-reduce:transition-none ${focusStyle}" aria-controls="mobile-menu" aria-expanded="false" aria-label="Open navigation menu">
                            <span class="text-xs font-semibold hidden min-[360px]:inline group-aria-expanded:hidden">Menu</span>
                            <span class="text-xs font-semibold hidden min-[360px]:group-aria-expanded:inline">Close</span>
                            <svg class="group-aria-expanded:hidden" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 8h16M9 16h11"/></svg>
                            <svg class="hidden group-aria-expanded:block" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
                        </button>
                    </div>
                </div>

                <!-- Separate backdrop, never a pseudo-element over the links -->
                <div data-mobile-backdrop class="hidden md:hidden absolute top-full inset-x-0 h-screen bg-slate-950/70 backdrop-blur-sm" aria-hidden="true"></div>
                <div id="mobile-menu" class="hidden md:hidden absolute top-full inset-x-0 px-3 pt-2 pb-3 max-h-[calc(100vh-4rem)] supports-[height:100dvh]:max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain">
                    <div class="max-w-lg mx-auto rounded-2xl border border-slate-700/80 bg-slate-950 shadow-2xl shadow-black/40 p-3 motion-safe:animate-[dtb-nav-enter_160ms_ease-out]">
                        <div class="flex items-center justify-between px-2 pt-1 pb-2">
                            <span class="text-xs font-semibold tracking-widest uppercase text-slate-400">Explore DTB</span>
                            <span class="text-xs text-blue-300">Sydney, Australia</span>
                        </div>
                        <div class="space-y-1">
                            ${mobileLinks.map(mobileRow).join('')}
                        </div>
                        <div class="mt-3 pt-3 border-t border-slate-800">
                            <div class="grid grid-cols-2 gap-2 mb-3">
                                <a href="/services/hardware-solutions" class="flex items-center justify-center gap-2 text-center min-h-[44px] rounded-lg border border-slate-700 bg-slate-900 px-2 text-xs font-semibold text-blue-200 hover:border-blue-400/50 ${focusStyle}"${getAriaCurrent('services/hardware-solutions')}><i class="fas fa-screwdriver-wrench" aria-hidden="true"></i>Computer repairs</a>
                                <a href="/services/it-support" class="flex items-center justify-center gap-2 text-center min-h-[44px] rounded-lg border border-slate-700 bg-slate-900 px-2 text-xs font-semibold text-blue-200 hover:border-blue-400/50 ${focusStyle}"${getAriaCurrent('services/it-support')}><i class="fas fa-headset" aria-hidden="true"></i>IT support</a>
                            </div>
                            <a href="/estimate" class="flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm px-4 py-3 ${focusStyle}"${getAriaCurrent('estimate')}><i class="fas fa-calculator" aria-hidden="true"></i>Get a project estimate <i class="fas fa-arrow-right text-xs ml-1" aria-hidden="true"></i></a>
                            <p class="text-xs text-center text-slate-400 mt-2">Free indicative estimate · No obligation</p>
                        </div>
                    </div>
                </div>
            </nav>
        `;
        
        this.menuToggleButton = this.querySelector('button[aria-controls="mobile-menu"]');
        this.mobileMenu = this.querySelector('#mobile-menu');
        this.mobileBackdrop = this.querySelector('[data-mobile-backdrop]');
        this.firstMenuItem = this.mobileMenu.querySelector('a');
        this.desktopQuery = window.matchMedia('(min-width: 768px)');
        this.boundToggle = () => this.toggleMobileMenu();
        this.boundKeyHandler = e => {
            if (e.key === 'Escape' && this.isMenuOpen()) {
                e.preventDefault();
                this.closeMobileMenu(true);
            }
        };
        this.boundOutsideClick = e => {
            if (!this.contains(e.target)) this.closeMobileMenu();
        };
        this.boundMenuClick = e => {
            const link = e.target.closest('a');
            if (link && this.mobileMenu.contains(link)) this.closeMobileMenu();
        };
        this.boundBackdropClick = () => this.closeMobileMenu(true);
        this.boundFocusOut = e => {
            // Non-modal disclosure: normal keyboard navigation is never trapped.
            if (this.isMenuOpen() && e.relatedTarget && !this.contains(e.relatedTarget)) this.closeMobileMenu();
        };
        this.boundViewport = e => { if (e.matches) this.closeMobileMenu(); };
        this.boundPageHide = () => this.closeMobileMenu();
        this.menuToggleButton.addEventListener('click', this.boundToggle);
        this.mobileMenu.addEventListener('click', this.boundMenuClick);
        this.mobileBackdrop.addEventListener('click', this.boundBackdropClick);
        this.addEventListener('focusout', this.boundFocusOut);
        this.desktopQuery.addEventListener('change', this.boundViewport);
        window.addEventListener('pagehide', this.boundPageHide);
    }

    isMenuOpen() {
        return !!this.mobileMenu && !this.mobileMenu.classList.contains('hidden');
    }

    toggleMobileMenu() {
        if (this.isMenuOpen()) return this.closeMobileMenu(true);
        if (!this.mobileMenu || this.desktopQuery.matches) return;
        this.mobileMenu.classList.remove('hidden');
        this.mobileBackdrop.classList.remove('hidden');
        this.menuToggleButton.setAttribute('aria-expanded', 'true');
        this.menuToggleButton.setAttribute('aria-label', 'Close navigation menu');
        document.addEventListener('keydown', this.boundKeyHandler);
        document.addEventListener('click', this.boundOutsideClick);
        if (this.firstMenuItem) this.firstMenuItem.focus();
    }

    closeMobileMenu(restoreFocus = false) {
        if (!this.mobileMenu) return;
        const wasOpen = this.isMenuOpen();
        this.mobileMenu.classList.add('hidden');
        this.mobileBackdrop.classList.add('hidden');
        this.menuToggleButton.setAttribute('aria-expanded', 'false');
        this.menuToggleButton.setAttribute('aria-label', 'Open navigation menu');
        document.removeEventListener('keydown', this.boundKeyHandler);
        document.removeEventListener('click', this.boundOutsideClick);
        if (restoreFocus && wasOpen && !this.desktopQuery.matches) this.menuToggleButton.focus();
    }

    disconnectedCallback() {
        if (!this.menuToggleButton) return;
        this.closeMobileMenu();
        this.menuToggleButton.removeEventListener('click', this.boundToggle);
        this.mobileMenu.removeEventListener('click', this.boundMenuClick);
        this.mobileBackdrop.removeEventListener('click', this.boundBackdropClick);
        this.removeEventListener('focusout', this.boundFocusOut);
        this.desktopQuery.removeEventListener('change', this.boundViewport);
        window.removeEventListener('pagehide', this.boundPageHide);
    }
}

customElements.define('nav-header', NavHeader);
