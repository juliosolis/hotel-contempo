// Retained alongside the Mailjet endpoint while the site uses AWeber.
const contactForm = document.querySelector('#contactform');
const contactStatus = document.querySelector('#message');
const contactSubmit = document.querySelector('#submit');

contactForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (contactSubmit.disabled) return;

    contactSubmit.disabled = true;
    contactStatus.textContent = 'Sending your message…';
    try {
        const response = await fetch(contactForm.action, {
            method: 'POST',
            headers: { Accept: 'application/json' },
            body: new URLSearchParams(new FormData(contactForm)),
        });
        const result = await response.json();
        contactStatus.textContent = result.message;
        if (response.ok) contactForm.reset();
    } catch {
        contactStatus.textContent = 'Your message could not be confirmed. Please try again or contact us by phone.';
    } finally {
        contactSubmit.disabled = false;
        contactStatus.focus();
    }
});
