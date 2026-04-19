const state = {
  adminToken: localStorage.getItem('adminToken') || null
};

function apiRequest(url, options = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (state.adminToken) headers['x-admin-token'] = state.adminToken;
  return fetch(url, { headers, ...options }).then(async (response) => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Request failed');
    return data;
  });
}

function renderEventCards(events, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  if (!events.length) {
    container.innerHTML = '<p class="message">No events match your search.</p>';
    return;
  }

  container.innerHTML = events.map((event) => {
    return `
      <article class="card event-card">
        <h3>${event.name}</h3>
        <div class="event-meta">
          <span><strong>Date & Time:</strong> ${event.datetime}</span>
          <span><strong>Venue:</strong> ${event.venue}</span>
          <span><strong>Category:</strong> ${event.category}</span>
        </div>
        <p>${event.description}</p>
        <a class="btn btn-primary" href="book.html?eventId=${event.id}">Book Now</a>
      </article>
    `;
  }).join('');
}

function loadFeaturedEvents() {
  apiRequest('/api/events')
    .then((data) => {
      const featured = data.events.slice(0, 3);
      renderEventCards(featured, 'featured-events');
    })
    .catch((err) => console.error(err));
}

function loadEvents(search = '') {
  const query = search ? `?search=${encodeURIComponent(search)}` : '';
  apiRequest(`/api/events${query}`)
    .then((data) => renderEventCards(data.events, 'events-grid'))
    .catch((err) => {
      const container = document.getElementById('events-grid');
      if (container) container.innerHTML = `<p class="message">${err.message}</p>`;
    });
}

function initBookingForm() {
  const select = document.getElementById('event-select');
  const message = document.getElementById('booking-message');
  const urlParams = new URLSearchParams(window.location.search);
  const eventId = urlParams.get('eventId');

  apiRequest('/api/events')
    .then((data) => {
      if (!data.events.length) {
        select.innerHTML = '<option value="">No events available</option>';
        return;
      }
      select.innerHTML = data.events
        .map((event) => `
          <option value="${event.id}" ${eventId === String(event.id) ? 'selected' : ''}>
            ${event.name} — ${event.datetime}
          </option>
        `)
        .join('');
    })
    .catch(() => {
      select.innerHTML = '<option value="">Unable to load events</option>';
    });

  document.getElementById('booking-form').addEventListener('submit', (event) => {
    event.preventDefault();
    message.textContent = '';
    const formData = new FormData(event.target);
    const payload = Object.fromEntries(formData.entries());

    apiRequest('/api/bookings', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
      .then((data) => {
        message.textContent = data.message;
        message.style.color = '#059669';
        event.target.reset();
      })
      .catch((err) => {
        message.textContent = err.message;
        message.style.color = '#b91c1c';
      });
  });
}

function initAuthForms() {
  const authMessage = document.getElementById('auth-message');
  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');

  loginForm.addEventListener('submit', (event) => {
    event.preventDefault();
    authMessage.textContent = '';
    const payload = Object.fromEntries(new FormData(event.target).entries());

    apiRequest('/api/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
      .then((data) => {
        authMessage.textContent = data.message;
        authMessage.style.color = '#059669';
      })
      .catch((err) => {
        authMessage.textContent = err.message;
        authMessage.style.color = '#b91c1c';
      });
  });

  registerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    authMessage.textContent = '';
    const payload = Object.fromEntries(new FormData(event.target).entries());

    apiRequest('/api/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
      .then((data) => {
        authMessage.textContent = data.message;
        authMessage.style.color = '#059669';
        registerForm.reset();
      })
      .catch((err) => {
        authMessage.textContent = err.message;
        authMessage.style.color = '#b91c1c';
      });
  });
}

function initContactForm() {
  const message = document.getElementById('contact-message');
  document.getElementById('contact-form').addEventListener('submit', (event) => {
    event.preventDefault();
    message.textContent = '';
    const payload = Object.fromEntries(new FormData(event.target).entries());

    apiRequest('/api/contact', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
      .then((data) => {
        message.textContent = data.message;
        message.style.color = '#059669';
        event.target.reset();
      })
      .catch((err) => {
        message.textContent = err.message;
        message.style.color = '#b91c1c';
      });
  });
}

function showAdminPanel() {
  const panel = document.getElementById('admin-panel');
  const loginCard = document.getElementById('admin-login-form').closest('.card');
  panel.classList.remove('hidden');
  loginCard.classList.add('hidden');
  loadAdminEvents();
  loadAdminBookings();
}

function initAdminPanel() {
  const message = document.getElementById('admin-message');
  const loginForm = document.getElementById('admin-login-form');
  const eventForm = document.getElementById('event-form');

  if (state.adminToken) {
    showAdminPanel();
  }

  loginForm.addEventListener('submit', (event) => {
    event.preventDefault();
    message.textContent = '';
    const payload = Object.fromEntries(new FormData(event.target).entries());

    apiRequest('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
      .then((data) => {
        state.adminToken = data.token;
        localStorage.setItem('adminToken', data.token);
        message.textContent = data.message;
        message.style.color = '#059669';
        showAdminPanel();
      })
      .catch((err) => {
        message.textContent = err.message;
        message.style.color = '#b91c1c';
      });
  });

  eventForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(event.target).entries());
    apiRequest('/api/admin/events', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
      .then(() => {
        event.target.reset();
        loadAdminEvents();
      })
      .catch((err) => {
        message.textContent = err.message;
        message.style.color = '#b91c1c';
      });
  });
}

function loadAdminEvents() {
  apiRequest('/api/admin/events')
    .then((data) => {
      const container = document.getElementById('admin-events-list');
      if (!container) return;
      container.innerHTML = data.events
        .map((event) => {
          return `
            <div class="admin-event-item">
              <h4>${event.name}</h4>
              <p><strong>Date:</strong> ${event.datetime}</p>
              <p><strong>Venue:</strong> ${event.venue}</p>
              <p><strong>Category:</strong> ${event.category}</p>
              <p>${event.description}</p>
              <div class="admin-event-actions">
                <button class="btn btn-secondary" onclick="editAdminEvent(${event.id})">Edit</button>
                <button class="btn btn-danger" onclick="deleteAdminEvent(${event.id})">Delete</button>
              </div>
            </div>
          `;
        })
        .join('');
    })
    .catch((err) => console.error(err));
}

function loadAdminBookings() {
  apiRequest('/api/admin/bookings')
    .then((data) => {
      const container = document.getElementById('admin-bookings-list');
      if (!container) return;
      if (!data.bookings.length) {
        container.innerHTML = '<p>No bookings found yet.</p>';
        return;
      }
      container.innerHTML = data.bookings
        .map((booking) => {
          return `
            <div class="admin-booking-item">
              <h4>${booking.name} — ${booking.eventName}</h4>
              <p><strong>Tickets:</strong> ${booking.tickets}</p>
              <p><strong>Register No:</strong> ${booking.registerNumber}</p>
              <p><strong>Email:</strong> ${booking.email}</p>
              <p><strong>Phone:</strong> ${booking.phone}</p>
              <p><strong>Booked:</strong> ${new Date(booking.createdAt).toLocaleString()}</p>
            </div>
          `;
        })
        .join('');
    })
    .catch((err) => console.error(err));
}

window.editAdminEvent = function (id) {
  apiRequest('/api/admin/events')
    .then((data) => {
      const event = data.events.find((item) => item.id === id);
      if (!event) return;
      const name = prompt('Event name', event.name);
      if (!name) return;
      const datetime = prompt('Date & Time', event.datetime);
      if (!datetime) return;
      const venue = prompt('Venue', event.venue);
      if (!venue) return;
      const category = prompt('Category', event.category);
      if (!category) return;
      const description = prompt('Description', event.description);
      if (!description) return;

      return apiRequest(`/api/admin/events/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name, datetime, venue, category, description })
      });
    })
    .then(() => loadAdminEvents())
    .catch((err) => console.error(err));
};

window.deleteAdminEvent = function (id) {
  if (!confirm('Delete this event permanently?')) return;
  apiRequest(`/api/admin/events/${id}`, { method: 'DELETE' })
    .then(() => loadAdminEvents())
    .catch((err) => console.error(err));
};

function initPage() {
  const page = document.body.dataset.page;
  if (page === 'home') loadFeaturedEvents();
  if (page === 'events') {
    loadEvents();
    document.getElementById('search-button').addEventListener('click', () => {
      const search = document.getElementById('event-search').value.trim();
      loadEvents(search);
    });
  }
  if (page === 'book') initBookingForm();
  if (page === 'login') initAuthForms();
  if (page === 'contact') initContactForm();
  if (page === 'admin') initAdminPanel();
}

document.addEventListener('DOMContentLoaded', initPage);
