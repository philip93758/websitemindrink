// Only the shared weekly example has a known equivalent in every translation.
const example = document.querySelector('.diary-example #example-week');
if (example) {
    const menu = document.querySelector('.language-dropdown');
    function updateTranslations() {
        const rect = example.closest('.diary-example').getBoundingClientRect();
        // The URL can still contain #example-week after scrolling back to the introduction.
        const reading = menu.open && scrollY > 0 && rect.top < innerHeight &&
            rect.bottom > document.querySelector('.header').getBoundingClientRect().bottom;
        const fragment = reading ? '#example-week' : '';
        for (const link of menu.querySelectorAll('a.language-option')) {
            if (link.pathname.endsWith('/blog/why-weekly-drinking-patterns-matter.html')) {
                link.setAttribute('href', link.pathname + fragment);
            }
        }
    }
    menu.addEventListener('toggle', updateTranslations);
    // Recheck if the reader scrolled with the language menu open.
    menu.addEventListener('click', event => {
        if (event.target.closest('a.language-option')) updateTranslations();
    }, true);
}

const questions = [...document.querySelectorAll('.faq-questions details[id]')];
if (questions.length) {
    // Restore before native scroll restoration. A cached document already has
    // its original controls and never runs this module again.
    function restoreQuestions() {
        const saved = history.state?.openQuestions;
        for (const question of questions) {
            question.open = Array.isArray(saved)
                ? saved.includes(question.id)
                : location.hash === '#' + question.id;
        }
    }
    restoreQuestions();
    window.addEventListener('hashchange', restoreQuestions);
    // The native toggle event can arrive after a quick keyboard navigation.
    const observer = new MutationObserver(() => {
        const openQuestions = questions.filter(item => item.open).map(item => item.id);
        history.replaceState({ ...history.state, openQuestions }, '');
    });
    for (const question of questions) observer.observe(question, { attributeFilter: ['open'] });
}
