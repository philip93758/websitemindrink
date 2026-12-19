const header = document.querySelector('.header-container');
const menuButton = header.querySelector('.menu-toggle');
const menu = header.querySelector('.nav');
const languageMenu = menu.querySelector('.language-dropdown');
const desktop = window.matchMedia('(min-width: 768px)');

// Older article templates put the button after the links. Match the homepage
// tab order so opening the menu and pressing Tab reaches the first link.
if (menu.nextElementSibling === menuButton) menu.before(menuButton);
menu.id ||= 'main-nav';
menuButton.setAttribute('aria-controls', menu.id);

function closeMenu(restoreFocus = false) {
    const wasOpen = menuButton.getAttribute('aria-expanded') === 'true';
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.classList.remove('active');
    menu.classList.remove('active');
    if (languageMenu) languageMenu.open = false;
    if (wasOpen && restoreFocus) menuButton.focus();
}

menuButton.addEventListener('click', () => {
    if (menuButton.getAttribute('aria-expanded') === 'true') {
        closeMenu();
        return;
    }
    menuButton.setAttribute('aria-expanded', 'true');
    menuButton.classList.add('active');
    menu.classList.add('active');
});

menu.addEventListener('click', event => {
    if (event.target.closest('a')) closeMenu();
});

function closeOutsideHeader(event) {
    if (!header.contains(event.target) && (menu.classList.contains('active') || languageMenu?.open)) closeMenu();
}
document.addEventListener('click', closeOutsideHeader);
document.addEventListener('focusin', closeOutsideHeader);

document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (languageMenu?.open && !menu.classList.contains('active')) {
        languageMenu.querySelector('summary').focus();
    }
    closeMenu(true);
});

desktop.addEventListener('change', () => closeMenu());

document.getElementById('current-year').textContent = new Date().getFullYear();
