const menu = document.querySelector('.guide-menu');

document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
        menu.open = false;
        menu.querySelector('summary').focus();
    }
});

function dismissOutside(event) {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
}

document.addEventListener('click', dismissOutside);
document.addEventListener('focusin', dismissOutside);
window.addEventListener('pagehide', () => { menu.open = false; });
