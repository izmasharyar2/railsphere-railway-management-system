// RAILSPHERE – Client-Side Application Logic (Vanilla JS)

class RailsphereApp {
    constructor() {
        this.currentUser = null;
        this.activeModule = 'dashboard';
        this.deleteCallback = null;
        
        // Cache DOM elements
        this.authPage = document.getElementById('auth-page');
        this.appContainer = document.getElementById('app-container');
        this.loginForm = document.getElementById('login-form');
        this.sidebarItems = document.querySelectorAll('.nav-item');
        this.modules = document.querySelectorAll('.module');
        
        // Data stores
        this.passengers = [];
        this.trains = [];
        this.stations = [];
        this.routes = [];
        this.bookings = [];
        this.payments = [];
        this.activeReport = 'passenger-booking';
        
        this.init();
    }

    init() {
        // Form submissions
        this.loginForm.addEventListener('submit', (e) => this.handleLogin(e));
        document.getElementById('btn-logout').addEventListener('click', () => this.handleLogout());
        
        // Routing/Sidebar navigation
        this.sidebarItems.forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                const module = item.getAttribute('data-module');
                this.switchTab(module);
            });
        });

        // Form handlers
        document.getElementById('passenger-form').addEventListener('submit', (e) => this.savePassenger(e));
        document.getElementById('train-form').addEventListener('submit', (e) => this.saveTrain(e));
        document.getElementById('station-form').addEventListener('submit', (e) => this.saveStation(e));
        document.getElementById('route-form').addEventListener('submit', (e) => this.saveRoute(e));
        document.getElementById('booking-form').addEventListener('submit', (e) => this.saveBooking(e));

        // Report category buttons
        const reportBtns = document.querySelectorAll('.report-type-btn');
        reportBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                reportBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.activeReport = btn.getAttribute('data-report');
                this.loadReportData();
            });
        });

        // Check login state
        const savedUser = localStorage.getItem('railsphere_user');
        if (savedUser) {
            this.currentUser = JSON.parse(savedUser);
            this.showMainApp();
        } else {
            this.showLoginScreen();
        }
    }

    // =========================================================================
    // AUTHENTICATION AND PAGE VIEW
    // =========================================================================

    showLoginScreen() {
        this.authPage.style.display = 'flex';
        this.appContainer.style.display = 'none';
        localStorage.removeItem('railsphere_user');
    }

    showMainApp() {
        this.authPage.style.display = 'none';
        this.appContainer.style.display = 'flex';
        
        // Update user UI details
        document.getElementById('profile-name').textContent = this.currentUser.FullName;
        document.getElementById('welcome-name').textContent = this.currentUser.FullName;
        document.getElementById('profile-role').textContent = this.currentUser.Role;
        document.getElementById('avatar-letter').textContent = this.currentUser.FullName.charAt(0).toUpperCase();

        // Admin restrictions
        const resetBtn = document.querySelector('.page-actions .btn-danger');
        if (resetBtn) {
            resetBtn.style.display = this.currentUser.Role === 'Admin' ? 'inline-flex' : 'none';
        }

        // Initialize default view
        this.switchTab('dashboard');
    }

    async handleLogin(e) {
        e.preventDefault();
        const email = document.getElementById('login-email').value;
        const password = document.getElementById('login-password').value;

        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            });
            const data = await res.json();
            
            if (data.success) {
                this.currentUser = data.user;
                localStorage.setItem('railsphere_user', JSON.stringify(data.user));
                this.showToast('Access Granted! Terminal loading...', 'success');
                this.showMainApp();
            } else {
                this.showToast(data.error || 'Authentication failed.', 'error');
            }
        } catch (err) {
            this.showToast('Network error connecting to SQL Server.', 'error');
        }
    }

    handleLogout() {
        this.showToast('Logged out successfully.', 'success');
        this.showLoginScreen();
    }

    switchTab(module) {
        this.activeModule = module;
        
        // Update sidebar visual indicator
        this.sidebarItems.forEach(item => {
            if (item.getAttribute('data-module') === module) {
                item.classList.add('active');
            } else {
                item.classList.remove('active');
            }
        });

        // Hide all modules, show current
        this.modules.forEach(mod => {
            mod.classList.remove('active');
        });
        document.getElementById(`module-${module}`).classList.add('active');

        // Fetch corresponding data
        this.fetchModuleData(module);
    }

    fetchModuleData(module) {
        switch (module) {
            case 'dashboard':
                this.loadDashboardStats();
                break;
            case 'passengers':
                this.loadPassengers();
                break;
            case 'trains':
                this.loadTrains();
                break;
            case 'stations':
                this.loadStations();
                break;
            case 'routes':
                this.loadRoutes();
                break;
            case 'bookings':
                this.loadBookings();
                break;
            case 'payments':
                this.loadPayments();
                break;
            case 'reports':
                this.loadReportData();
                break;
        }
    }

    // =========================================================================
    // TOAST NOTIFICATIONS
    // =========================================================================

    showToast(message, type = 'success') {
        const container = document.getElementById('notification-container');
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        
        const icon = type === 'success' ? 'fa-circle-check' : 'fa-circle-exclamation';
        toast.innerHTML = `
            <i class="fa-solid ${icon}" style="font-size: 1.2rem;"></i>
            <div>${message}</div>
        `;
        
        container.appendChild(toast);
        
        // Fade out and remove
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(-20px)';
            toast.style.transition = 'all 0.5s ease';
            setTimeout(() => {
                toast.remove();
            }, 500);
        }, 3500);
    }

    // =========================================================================
    // DIALOGS & MODALS
    // =========================================================================

    openModal(id) {
        document.getElementById(id).classList.add('active');
    }

    closeModal(id) {
        document.getElementById(id).classList.remove('active');
    }

    openConfirmDialog(message, callback) {
        document.getElementById('confirm-message').textContent = message;
        this.openModal('confirm-modal');
        
        const actionBtn = document.getElementById('confirm-action-btn');
        // Clear previous listeners
        const newBtn = actionBtn.cloneNode(true);
        actionBtn.parentNode.replaceChild(newBtn, actionBtn);
        
        newBtn.addEventListener('click', () => {
            callback();
            this.closeModal('confirm-modal');
        });
    }

    // =========================================================================
    // 1. DASHBOARD COMPONENT
    // =========================================================================

    animateCounter(elementId, targetValue, suffix = '', prefix = '') {
        const el = document.getElementById(elementId);
        if (!el) return;
        
        let startVal = 0;
        const duration = 1200; // 1.2 seconds animation
        const startTime = performance.now();
        
        const update = (timestamp) => {
            const progress = Math.min((timestamp - startTime) / duration, 1);
            const easeProgress = progress * (2 - progress); // Ease out quad
            const currentVal = startVal + easeProgress * (targetValue - startVal);
            
            if (prefix === '$') {
                el.textContent = `${prefix}${currentVal.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
            } else if (typeof targetValue === 'number') {
                el.textContent = `${prefix}${Math.floor(currentVal).toLocaleString()}${suffix}`;
            } else {
                el.textContent = targetValue; // Fallback for strings
            }
            
            if (progress < 1) {
                requestAnimationFrame(update);
            }
        };
        requestAnimationFrame(update);
    }

    renderRevenueChart(chartData) {
        const ctx = document.getElementById('chart-revenue').getContext('2d');
        if (this.revenueChart) this.revenueChart.destroy();
        
        // Handle empty datasets
        const labels = chartData.length > 0 ? chartData.map(item => item.PaymentDate) : ['No Data'];
        const data = chartData.length > 0 ? chartData.map(item => item.DailyRevenue) : [0];
        
        this.revenueChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Daily Revenue ($)',
                    data: data,
                    borderColor: '#f5c518',
                    backgroundColor: 'rgba(245, 197, 24, 0.1)',
                    borderWidth: 2,
                    fill: true,
                    tension: 0.3,
                    pointBackgroundColor: '#f5c518'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false }
                },
                scales: {
                    x: { grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#8892b0', font: { family: 'Outfit' } } },
                    y: { grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#8892b0', font: { family: 'Outfit' } } }
                }
            }
        });
    }

    renderBookingTrendChart(chartData) {
        const ctx = document.getElementById('chart-booking-trend').getContext('2d');
        if (this.bookingTrendChart) this.bookingTrendChart.destroy();
        
        const labels = chartData.length > 0 ? chartData.map(item => item.BookingDate) : ['No Data'];
        const data = chartData.length > 0 ? chartData.map(item => item.DailyBookings) : [0];
        
        this.bookingTrendChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Bookings Count',
                    data: data,
                    backgroundColor: 'rgba(100, 255, 218, 0.25)',
                    borderColor: '#64ffda',
                    borderWidth: 1.5
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false }
                },
                scales: {
                    x: { grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#8892b0', font: { family: 'Outfit' } } },
                    y: { grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#8892b0', font: { family: 'Outfit' } } }
                }
            }
        });
    }

    renderOccupancyChart(trainsData) {
        const ctx = document.getElementById('chart-occupancy').getContext('2d');
        if (this.occupancyChart) this.occupancyChart.destroy();
        
        let total = 0;
        let available = 0;
        
        trainsData.forEach(t => {
            if (t.TrainStatus === 'Active') {
                total += t.TotalSeats;
                available += t.AvailableSeats;
            }
        });
        
        const booked = total - available;
        
        this.occupancyChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Booked Seats', 'Available Seats'],
                datasets: [{
                    data: [booked, available],
                    backgroundColor: ['rgba(245, 197, 24, 0.6)', 'rgba(100, 255, 218, 0.35)'],
                    borderColor: ['#f5c518', '#64ffda'],
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { color: '#8892b0', font: { family: 'Outfit', size: 11 } }
                    }
                }
            }
        });
    }

    async loadDashboardStats() {
        try {
            const res = await fetch('/api/dashboard/stats');
            const data = await res.json();

            if (!res.ok || data.error) {
                const msg = data.error || `Server error ${res.status}`;
                this.showToast('Dashboard error: ' + msg, 'error');
                console.error('Dashboard API error:', msg);
                return;
            }
            
            // 1. KPI Counters with animations
            this.animateCounter('stat-trains', data.total_trains || 0);
            this.animateCounter('stat-passengers', data.total_passengers || 0);
            this.animateCounter('stat-bookings', data.total_bookings || 0);
            this.animateCounter('stat-revenue', data.revenue || 0, '', '$');
            
            // Secondary KPIs
            this.animateCounter('stat-avail-seats', data.available_seats || 0);
            this.animateCounter('stat-pending-payments', data.pending_payments || 0);
            
            const popularTrainEl = document.getElementById('stat-popular-train');
            if (popularTrainEl) popularTrainEl.textContent = data.popular_train || 'None';

            // 2. Charts
            this.renderRevenueChart(data.revenue_chart);
            this.renderBookingTrendChart(data.booking_chart);
            this.renderOccupancyChart(data.trains_status);

            // 3. Live Train Fleet Monitor
            const trainContainer = document.getElementById('dashboard-train-status-container');
            trainContainer.innerHTML = '';
            
            data.trains_status.forEach(t => {
                const bookedSeats = t.TotalSeats - t.AvailableSeats;
                const occPercentage = Math.round((bookedSeats / t.TotalSeats) * 100);
                const statusClass = t.TrainStatus.toLowerCase();
                const routeText = t.SourceCity ? `${t.SourceCity} to ${t.DestinationCity}` : 'Unassigned Route';
                
                const card = document.createElement('div');
                card.className = 'train-status-card';
                card.innerHTML = `
                    <div class="train-status-header">
                        <div class="train-status-title">${t.TrainName}</div>
                        <span class="badge badge-${statusClass}">${t.TrainStatus}</span>
                    </div>
                    <div class="train-status-route">
                        <i class="fa-solid fa-route"></i> ${routeText}
                    </div>
                    <div>
                        <div class="occupancy-stat-label">
                            <span>Occupancy</span>
                            <strong>${occPercentage}% (${bookedSeats}/${t.TotalSeats} Seats)</strong>
                        </div>
                        <div class="occupancy-progress-bar">
                            <div class="occupancy-progress-fill" style="width: ${occPercentage}%"></div>
                        </div>
                    </div>
                `;
                trainContainer.appendChild(card);
            });

            // 4. Recent Bookings Table Renders
            const bookingsTbody = document.querySelector('#dashboard-bookings-table tbody');
            bookingsTbody.innerHTML = '';
            
            if (!data.recent_bookings || data.recent_bookings.length === 0) {
                bookingsTbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">No recent bookings logged.</td></tr>';
            } else {
                data.recent_bookings.forEach(bk => {
                    // NULL SAFE: PaymentStatus and TotalFare can be null
                    const status = bk.PaymentStatus || 'Pending';
                    const statusClass = status.toLowerCase();
                    const fare = (bk.TotalFare != null) ? Number(bk.TotalFare).toFixed(2) : '0.00';
                    const tr = document.createElement('tr');
                    tr.innerHTML = `
                        <td><strong>#BK-${bk.BookingID}</strong></td>
                        <td>${bk.PassengerName || '-'}</td>
                        <td>${bk.TrainName || '-'}</td>
                        <td>${bk.SeatsBooked || 0}</td>
                        <td><strong>$${fare}</strong></td>
                        <td><span class="badge badge-${statusClass}">${status}</span></td>
                    `;
                    bookingsTbody.appendChild(tr);
                });
            }

            // 5. Recent Payments Table Renders
            const paymentsTbody = document.querySelector('#dashboard-payments-table tbody');
            paymentsTbody.innerHTML = '';
            
            if (!data.recent_payments || data.recent_payments.length === 0) {
                paymentsTbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">No payment transactions logged.</td></tr>';
            } else {
                data.recent_payments.forEach(pay => {
                    // NULL SAFE: PaymentStatus, Amount, PaymentDate can be null
                    const payStatus = pay.PaymentStatus || 'Pending';
                    const payStatusClass = payStatus.toLowerCase();
                    const amount = (pay.Amount != null) ? Number(pay.Amount).toFixed(2) : '0.00';
                    const payDate = pay.PaymentDate ? pay.PaymentDate.split(' ')[0] : 'N/A';
                    const tr = document.createElement('tr');
                    tr.innerHTML = `
                        <td><strong>#PAY-${pay.PaymentID}</strong></td>
                        <td>#BK-${pay.BookingID}</td>
                        <td>${pay.PassengerName || '-'}</td>
                        <td><strong>$${amount}</strong></td>
                        <td>${payDate}</td>
                        <td><span class="badge badge-${payStatusClass}">${payStatus}</span></td>
                    `;
                    paymentsTbody.appendChild(tr);
                });
            }

            // 6. Station Network Topology Renders
            const mapContainer = document.getElementById('route-map-container');
            mapContainer.innerHTML = '';
            const routeItems = (data.trains_status || []).filter(ts => ts.SourceCity);
            
            if (routeItems.length === 0) {
                mapContainer.innerHTML = '<div style="text-align:center; padding:20px; color:var(--text-secondary);"><i class="fa-solid fa-route" style="font-size:2rem; opacity:0.3; display:block; margin-bottom:8px;"></i>No network routes assigned yet.</div>';
            } else {
                routeItems.forEach(ts => {
                    const node = document.createElement('div');
                    node.className = 'topo-node';
                    const dist = ts.Distance ? `${ts.Distance} km` : 'N/A';
                    const statusCls = (ts.TrainStatus || 'active').toLowerCase();
                    node.innerHTML = `
                        <div style="display:flex; align-items:center; gap:12px;">
                            <div class="topo-station-icon"><i class="fa-solid fa-train"></i></div>
                            <div>
                                <div style="font-weight:700; font-size:0.9rem; color:var(--text-primary);">
                                    <span style="color:var(--gold);">${ts.SourceCity}</span>
                                    <i class="fa-solid fa-arrow-right-long" style="color:var(--accent-blue); margin:0 6px; font-size:0.7rem;"></i>
                                    <span style="color:var(--gold);">${ts.DestinationCity}</span>
                                </div>
                                <div style="font-size:0.75rem; color:var(--text-secondary); margin-top:3px;">
                                    <i class="fa-solid fa-train" style="margin-right:4px;"></i>${ts.TrainName} &nbsp;|&nbsp; <i class="fa-solid fa-ruler-horizontal" style="margin-right:4px;"></i>${dist}
                                </div>
                            </div>
                        </div>
                        <span class="badge badge-${statusCls}">${ts.TrainStatus || 'Active'}</span>
                    `;
                    mapContainer.appendChild(node);
                });
            }

            // 7. SQL Booking Activity Timeline Renders
            const timelineContainer = document.getElementById('timeline-activity-container');
            timelineContainer.innerHTML = '';
            
            if (!data.booking_logs || data.booking_logs.length === 0) {
                timelineContainer.innerHTML = '<div style="text-align:center; padding:20px; color:var(--text-secondary);"><i class="fa-solid fa-clock" style="font-size:2rem; opacity:0.3; display:block; margin-bottom:8px;"></i>No audit transactions logged yet.</div>';
            } else {
                data.booking_logs.forEach(log => {
                    const item = document.createElement('div');
                    item.className = 'timeline-item';
                    const logDate = log.LogDate ? log.LogDate.split('.')[0] : 'N/A';
                    const actionIcon = log.ActionType === 'INSERT' ? 'fa-plus-circle' : log.ActionType === 'DELETE' ? 'fa-trash-circle' : 'fa-pen-circle';
                    const actionColor = log.ActionType === 'INSERT' ? 'var(--success)' : log.ActionType === 'DELETE' ? 'var(--danger)' : 'var(--gold)';
                    item.innerHTML = `
                        <div class="timeline-item-title">
                            <i class="fa-solid ${actionIcon}" style="color:${actionColor}; margin-right:6px;"></i>
                            ${log.ActionType} — Booking <strong>#BK-${log.BookingID}</strong>
                        </div>
                        <div class="timeline-item-desc">${log.LogDetails || 'No details'}</div>
                        <span class="timeline-item-time"><i class="fa-solid fa-clock"></i> ${logDate}</span>
                    `;
                    timelineContainer.appendChild(item);
                });
            }

        } catch (err) {
            this.showToast('Dashboard error: ' + err.message, 'error');
            console.error('Dashboard render error:', err);
        }
    }

    // =========================================================================
    // 2. PASSENGER COMPONENT
    // =========================================================================

    async loadPassengers() {
        try {
            const res = await fetch('/api/passengers');
            this.passengers = await res.json();
            this.renderPassengers(this.passengers);
        } catch (err) {
            this.showToast('Failed to fetch passenger logs.', 'error');
        }
    }

    renderPassengers(data) {
        const tbody = document.querySelector('#passengers-table tbody');
        tbody.innerHTML = '';
        
        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">No passenger logs found matching filters.</td></tr>';
            return;
        }
        
        data.forEach(p => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${p.PassengerID}</td>
                <td><strong>${p.PassengerName}</strong></td>
                <td><code>${p.CNIC}</code></td>
                <td>${p.Phone}</td>
                <td><i class="fa-solid ${p.Gender === 'Male' ? 'fa-mars' : p.Gender === 'Female' ? 'fa-venus' : 'fa-genderless'}" style="color:var(--gold); margin-right:5px;"></i> ${p.Gender}</td>
                <td style="text-align: right;">
                    <button class="btn-icon btn-edit" onclick="app.openEditPassengerModal(${p.PassengerID})" title="Edit"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn-icon btn-delete" onclick="app.deletePassenger(${p.PassengerID})" title="Delete"><i class="fa-solid fa-trash"></i></button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    filterPassengersTable() {
        const query = document.getElementById('passenger-search').value.toLowerCase();
        const gender = document.getElementById('passenger-gender-filter').value;
        
        const filtered = this.passengers.filter(p => {
            const matchQuery = p.PassengerName.toLowerCase().includes(query) || p.CNIC.includes(query);
            const matchGender = gender === '' || p.Gender === gender;
            return matchQuery && matchGender;
        });
        
        this.renderPassengers(filtered);
    }

    openAddPassengerModal() {
        document.getElementById('passenger-modal-title').textContent = "Register Passenger";
        document.getElementById('passenger-id-input').value = "";
        document.getElementById('passenger-form').reset();
        this.openModal('passenger-modal');
    }

    openEditPassengerModal(id) {
        const passenger = this.passengers.find(p => p.PassengerID === id);
        if (!passenger) return;
        
        document.getElementById('passenger-modal-title').textContent = "Edit Passenger details";
        document.getElementById('passenger-id-input').value = passenger.PassengerID;
        document.getElementById('p-name').value = passenger.PassengerName;
        document.getElementById('p-cnic').value = passenger.CNIC;
        document.getElementById('p-phone').value = passenger.Phone;
        document.getElementById('p-gender').value = passenger.Gender;
        
        this.openModal('passenger-modal');
    }

    async savePassenger(e) {
        e.preventDefault();
        const id = document.getElementById('passenger-id-input').value;
        const passengerData = {
            PassengerName: document.getElementById('p-name').value.trim(),
            CNIC: document.getElementById('p-cnic').value.trim(),
            Phone: document.getElementById('p-phone').value.trim(),
            Gender: document.getElementById('p-gender').value
        };

        // Form validations
        if (!/^\d{5}-\d{7}-\d{1}$/.test(passengerData.CNIC)) {
            this.showToast('CNIC format must be valid (XXXXX-XXXXXXX-X).', 'error');
            return;
        }

        const method = id ? 'PUT' : 'POST';
        const url = id ? `/api/passengers/${id}` : '/api/passengers';

        try {
            const res = await fetch(url, {
                method: method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(passengerData)
            });
            const data = await res.json();
            
            if (data.success) {
                this.showToast(data.message, 'success');
                this.closeModal('passenger-modal');
                this.loadPassengers();
            } else {
                this.showToast(data.error || 'Operation failed.', 'error');
            }
        } catch (err) {
            this.showToast('Error contacting SQL server.', 'error');
        }
    }

    deletePassenger(id) {
        this.openConfirmDialog(
            "Are you sure you want to delete this passenger? All bookings and tickets registered to this passenger will be permanently removed.",
            async () => {
                try {
                    const res = await fetch(`/api/passengers/${id}`, { method: 'DELETE' });
                    const data = await res.json();
                    if (data.success) {
                        this.showToast(data.message, 'success');
                        this.loadPassengers();
                    } else {
                        this.showToast(data.error || 'Failed to delete passenger.', 'error');
                    }
                } catch (err) {
                    this.showToast('Database deletion failed.', 'error');
                }
            }
        );
    }

    // =========================================================================
    // 3. TRAIN COMPONENT
    // =========================================================================

    async loadTrains() {
        try {
            const res = await fetch('/api/trains');
            this.trains = await res.json();
            this.renderTrains(this.trains);
        } catch (err) {
            this.showToast('Failed to fetch train fleet statistics.', 'error');
        }
    }

    renderTrains(data) {
        const tbody = document.querySelector('#trains-table tbody');
        tbody.innerHTML = '';
        
        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">No trains found matching filters.</td></tr>';
            return;
        }
        
        data.forEach(t => {
            const statusBadge = `<span class="badge badge-${t.TrainStatus.toLowerCase()}">${t.TrainStatus}</span>`;
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${t.TrainID}</td>
                <td><strong>${t.TrainName}</strong></td>
                <td>${t.TotalSeats}</td>
                <td><strong>${t.AvailableSeats}</strong></td>
                <td>${statusBadge}</td>
                <td style="text-align: right;">
                    <button class="btn-icon btn-edit" onclick="app.openEditTrainModal(${t.TrainID})" title="Edit"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn-icon btn-delete" onclick="app.deleteTrain(${t.TrainID})" title="Delete"><i class="fa-solid fa-trash"></i></button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    filterTrainsTable() {
        const query = document.getElementById('train-search').value.toLowerCase();
        const status = document.getElementById('train-status-filter').value;
        
        const filtered = this.trains.filter(t => {
            const matchQuery = t.TrainName.toLowerCase().includes(query);
            const matchStatus = status === '' || t.TrainStatus === status;
            return matchQuery && matchStatus;
        });
        
        this.renderTrains(filtered);
    }

    openAddTrainModal() {
        document.getElementById('train-modal-title').textContent = "Commission Train fleet unit";
        document.getElementById('train-id-input').value = "";
        document.getElementById('train-form').reset();
        document.getElementById('t-seats').disabled = false;
        this.openModal('train-modal');
    }

    openEditTrainModal(id) {
        const train = this.trains.find(t => t.TrainID === id);
        if (!train) return;
        
        document.getElementById('train-modal-title').textContent = "Modify Train FLEET unit";
        document.getElementById('train-id-input').value = train.TrainID;
        document.getElementById('t-name').value = train.TrainName;
        document.getElementById('t-seats').value = train.TotalSeats;
        document.getElementById('t-status').value = train.TrainStatus;
        
        this.openModal('train-modal');
    }

    async saveTrain(e) {
        e.preventDefault();
        const id = document.getElementById('train-id-input').value;
        const trainData = {
            TrainName: document.getElementById('t-name').value.trim(),
            TotalSeats: parseInt(document.getElementById('t-seats').value),
            TrainStatus: document.getElementById('t-status').value
        };

        if (trainData.TotalSeats <= 0) {
            this.showToast('Seats must be a positive integer.', 'error');
            return;
        }

        const method = id ? 'PUT' : 'POST';
        const url = id ? `/api/trains/${id}` : '/api/trains';

        try {
            const res = await fetch(url, {
                method: method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(trainData)
            });
            const data = await res.json();
            
            if (data.success) {
                this.showToast(data.message, 'success');
                this.closeModal('train-modal');
                this.loadTrains();
            } else {
                this.showToast(data.error || 'Failed to record train.', 'error');
            }
        } catch (err) {
            this.showToast('Database write error.', 'error');
        }
    }

    deleteTrain(id) {
        this.openConfirmDialog(
            "Are you sure you want to scrap this train unit? This will cancel all associated routes and is non-reversible.",
            async () => {
                try {
                    const res = await fetch(`/api/trains/${id}`, { method: 'DELETE' });
                    const data = await res.json();
                    if (data.success) {
                        this.showToast(data.message, 'success');
                        this.loadTrains();
                    } else {
                        this.showToast(data.error || 'Failed to remove train.', 'error');
                    }
                } catch (err) {
                    this.showToast('Database communication failed.', 'error');
                }
            }
        );
    }

    // =========================================================================
    // 4. STATIONS COMPONENT
    // =========================================================================

    async loadStations() {
        try {
            const res = await fetch('/api/stations');
            this.stations = await res.json();
            this.renderStations(this.stations);
        } catch (err) {
            this.showToast('Failed to load stations.', 'error');
        }
    }

    renderStations(data) {
        const tbody = document.querySelector('#stations-table tbody');
        tbody.innerHTML = '';
        
        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;">No terminals registered.</td></tr>';
            return;
        }
        
        data.forEach(s => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${s.StationID}</td>
                <td><strong>${s.StationName}</strong></td>
                <td>${s.City}</td>
                <td style="text-align: right;">
                    <button class="btn-icon btn-edit" onclick="app.openEditStationModal(${s.StationID})" title="Edit"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn-icon btn-delete" onclick="app.deleteStation(${s.StationID})" title="Delete"><i class="fa-solid fa-trash"></i></button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    filterStationsTable() {
        const query = document.getElementById('station-search').value.toLowerCase();
        const filtered = this.stations.filter(s => 
            s.StationName.toLowerCase().includes(query) || s.City.toLowerCase().includes(query)
        );
        this.renderStations(filtered);
    }

    openAddStationModal() {
        document.getElementById('station-modal-title').textContent = "Register Station Terminal";
        document.getElementById('station-id-input').value = "";
        document.getElementById('station-form').reset();
        this.openModal('station-modal');
    }

    openEditStationModal(id) {
        const s = this.stations.find(st => st.StationID === id);
        if (!s) return;
        
        document.getElementById('station-modal-title').textContent = "Edit Station Terminal";
        document.getElementById('station-id-input').value = s.StationID;
        document.getElementById('s-name').value = s.StationName;
        document.getElementById('s-city').value = s.City;
        
        this.openModal('station-modal');
    }

    async saveStation(e) {
        e.preventDefault();
        const id = document.getElementById('station-id-input').value;
        const stationData = {
            StationName: document.getElementById('s-name').value.trim(),
            City: document.getElementById('s-city').value.trim()
        };

        const method = id ? 'PUT' : 'POST';
        const url = id ? `/api/stations/${id}` : '/api/stations';

        try {
            const res = await fetch(url, {
                method: method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(stationData)
            });
            const data = await res.json();
            
            if (data.success) {
                this.showToast(data.message, 'success');
                this.closeModal('station-modal');
                this.loadStations();
            } else {
                this.showToast(data.error || 'Failed to save station.', 'error');
            }
        } catch (err) {
            this.showToast('Database connection failed.', 'error');
        }
    }

    deleteStation(id) {
        this.openConfirmDialog(
            "Are you sure you want to delete this station? All routes linked to it must be removed first.",
            async () => {
                try {
                    const res = await fetch(`/api/stations/${id}`, { method: 'DELETE' });
                    const data = await res.json();
                    if (data.success) {
                        this.showToast(data.message, 'success');
                        this.loadStations();
                    } else {
                        this.showToast(data.error || 'Failed to delete.', 'error');
                    }
                } catch (err) {
                    this.showToast('Error removing record.', 'error');
                }
            }
        );
    }

    // =========================================================================
    // 5. ROUTES COMPONENT
    // =========================================================================

    async loadRoutes() {
        try {
            const res = await fetch('/api/routes');
            this.routes = await res.json();
            this.renderRoutes(this.routes);
        } catch (err) {
            this.showToast('Failed to fetch routes.', 'error');
        }
    }

    renderRoutes(data) {
        const tbody = document.querySelector('#routes-table tbody');
        tbody.innerHTML = '';
        
        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">No route maps defined.</td></tr>';
            return;
        }
        
        data.forEach(r => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${r.RouteID}</td>
                <td><strong>${r.TrainName}</strong></td>
                <td>${r.SourceStation} (City: ${r.SourceCity})</td>
                <td>${r.DestinationStation} (City: ${r.DestinationCity})</td>
                <td><strong>${r.Distance} km</strong></td>
                <td style="text-align: right;">
                    <button class="btn-icon btn-edit" onclick="app.openEditRouteModal(${r.RouteID})" title="Edit"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn-icon btn-delete" onclick="app.deleteRoute(${r.RouteID})" title="Delete"><i class="fa-solid fa-trash"></i></button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    filterRoutesTable() {
        const query = document.getElementById('route-search').value.toLowerCase();
        const filtered = this.routes.filter(r => 
            r.TrainName.toLowerCase().includes(query) || 
            r.SourceStation.toLowerCase().includes(query) || 
            r.DestinationStation.toLowerCase().includes(query)
        );
        this.renderRoutes(filtered);
    }

    async populateRouteFormDropdowns() {
        const trainSelect = document.getElementById('r-train');
        const srcSelect = document.getElementById('r-source');
        const destSelect = document.getElementById('r-dest');
        
        trainSelect.innerHTML = '<option value="">-- Select Train --</option>';
        srcSelect.innerHTML = '<option value="">-- Select Terminal --</option>';
        destSelect.innerHTML = '<option value="">-- Select Terminal --</option>';

        // Fetch latest list if empty
        if (this.trains.length === 0) {
            const r1 = await fetch('/api/trains');
            this.trains = await r1.json();
        }
        if (this.stations.length === 0) {
            const r2 = await fetch('/api/stations');
            this.stations = await r2.json();
        }

        this.trains.forEach(t => {
            trainSelect.innerHTML += `<option value="${t.TrainID}">${t.TrainName} (Cap: ${t.TotalSeats})</option>`;
        });
        this.stations.forEach(s => {
            const optionStr = `<option value="${s.StationID}">${s.StationName} (${s.City})</option>`;
            srcSelect.innerHTML += optionStr;
            destSelect.innerHTML += optionStr;
        });
    }

    async openAddRouteModal() {
        await this.populateRouteFormDropdowns();
        document.getElementById('route-modal-title').textContent = "Map Train Route Route";
        document.getElementById('route-id-input').value = "";
        document.getElementById('route-form').reset();
        this.openModal('route-modal');
    }

    async openEditRouteModal(id) {
        await this.populateRouteFormDropdowns();
        const r = this.routes.find(rt => rt.RouteID === id);
        if (!r) return;
        
        document.getElementById('route-modal-title').textContent = "Edit Train Route Mapping";
        document.getElementById('route-id-input').value = r.RouteID;
        document.getElementById('r-train').value = r.TrainID;
        document.getElementById('r-source').value = r.SourceStationID;
        document.getElementById('r-dest').value = r.DestinationStationID;
        document.getElementById('r-distance').value = r.Distance;
        
        this.openModal('route-modal');
    }

    async saveRoute(e) {
        e.preventDefault();
        const id = document.getElementById('route-id-input').value;
        const routeData = {
            TrainID: parseInt(document.getElementById('r-train').value),
            SourceStationID: parseInt(document.getElementById('r-source').value),
            DestinationStationID: parseInt(document.getElementById('r-dest').value),
            Distance: parseFloat(document.getElementById('r-distance').value)
        };

        if (routeData.SourceStationID === routeData.DestinationStationID) {
            this.showToast('Source and Destination station terminals cannot be identical.', 'error');
            return;
        }
        if (routeData.Distance <= 0) {
            this.showToast('Distance must be positive.', 'error');
            return;
        }

        const method = id ? 'PUT' : 'POST';
        const url = id ? `/api/routes/${id}` : '/api/routes';

        try {
            const res = await fetch(url, {
                method: method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(routeData)
            });
            const data = await res.json();
            
            if (data.success) {
                this.showToast(data.message, 'success');
                this.closeModal('route-modal');
                this.loadRoutes();
            } else {
                this.showToast(data.error || 'Failed to map route.', 'error');
            }
        } catch (err) {
            this.showToast('Database execution error.', 'error');
        }
    }

    deleteRoute(id) {
        this.openConfirmDialog(
            "Are you sure you want to delete this route layout from database logs?",
            async () => {
                try {
                    const res = await fetch(`/api/routes/${id}`, { method: 'DELETE' });
                    const data = await res.json();
                    if (data.success) {
                        this.showToast(data.message, 'success');
                        this.loadRoutes();
                    } else {
                        this.showToast(data.error || 'Failed to remove route.', 'error');
                    }
                } catch (err) {
                    this.showToast('Database communication error.', 'error');
                }
            }
        );
    }

    // =========================================================================
    // 6. BOOKING OPERATIONS (Stored Procedures & Transactions)
    // =========================================================================

    async loadBookings() {
        try {
            const res = await fetch('/api/bookings');
            const data = await res.json();

            if (!res.ok || data.error) {
                const msg = data.error || `Server error ${res.status}`;
                this.showToast('Failed to fetch bookings: ' + msg, 'error');
                console.error('Bookings API error:', msg);
                // Render empty state so table doesn't break
                this.bookings = [];
                this.renderBookings([]);
                return;
            }

            this.bookings = Array.isArray(data) ? data : [];
            this.renderBookings(this.bookings);
        } catch (err) {
            this.showToast('Failed to fetch bookings list. Check server connection.', 'error');
            console.error('Bookings fetch exception:', err);
            this.bookings = [];
            this.renderBookings([]);
        }
    }

    renderBookings(data) {
        const tbody = document.querySelector('#bookings-table tbody');
        tbody.innerHTML = '';
        
        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;">No reservation logs.</td></tr>';
            return;
        }
        
        data.forEach(b => {
            // NULL SAFE: PaymentStatus, TotalFare, JourneyDate can be null
            const payStatus = b.PaymentStatus || 'Pending';
            const statusBadge = `<span class="badge badge-${payStatus.toLowerCase()}">${payStatus}</span>`;
            const routeText = b.SourceStation ? `${b.SourceStation} to ${b.DestinationStation}` : 'No route mapped';
            const fare = (b.TotalFare != null) ? Number(b.TotalFare).toFixed(2) : '0.00';
            const journeyDate = b.JourneyDate || 'Not Set';
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>#BK-${b.BookingID}</strong></td>
                <td><strong>${b.PassengerName || '-'}</strong><br><small style="color:var(--text-secondary);">${b.CNIC || ''}</small></td>
                <td>${b.TrainName || '-'}</td>
                <td>${routeText}</td>
                <td>${b.SeatsBooked || 0}</td>
                <td><strong>$${fare}</strong></td>
                <td>${statusBadge}</td>
                <td><code>${journeyDate}</code></td>
                <td style="text-align: right; white-space:nowrap;">
                    <button class="btn btn-secondary" style="padding: 6px 12px; font-size:0.75rem;" onclick="app.showTicketVoucher(${b.BookingID})" title="View Ticket"><i class="fa-solid fa-receipt"></i> Voucher</button>
                    <button class="btn-icon btn-delete" onclick="app.cancelBooking(${b.BookingID})" title="Cancel Booking"><i class="fa-solid fa-ban"></i></button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    filterBookingsTable() {
        const query = document.getElementById('booking-search').value.toLowerCase();
        const filtered = this.bookings.filter(b => 
            b.PassengerName.toLowerCase().includes(query) || 
            b.CNIC.includes(query) || 
            b.BookingID.toString().includes(query) ||
            b.TrainName.toLowerCase().includes(query)
        );
        this.renderBookings(filtered);
    }

    async openNewBookingModal() {
        const pSelect = document.getElementById('b-passenger');
        const tSelect = document.getElementById('b-train');
        
        pSelect.innerHTML = '<option value="">-- Choose Passenger --</option>';
        tSelect.innerHTML = '<option value="">-- Choose Train Route --</option>';
        
        document.getElementById('booking-train-detail').style.display = 'none';
        document.getElementById('bk-calc-fare-label').textContent = "$0.00";
        document.getElementById('booking-form').reset();
        
        // Default journey date to tomorrow
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        document.getElementById('b-date').value = tomorrow.toISOString().split('T')[0];

        // Ensure routes & passengers are pre-fetched
        const r1 = await fetch('/api/passengers');
        this.passengers = await r1.json();
        
        const r2 = await fetch('/api/routes');
        this.routes = await r2.json();

        // Populate passengers dropdown
        this.passengers.forEach(p => {
            pSelect.innerHTML += `<option value="${p.PassengerID}">${p.PassengerName} (${p.CNIC})</option>`;
        });

        // Populate trains route dropdown (only Active trains with distance mapped routes)
        this.routes.forEach(r => {
            tSelect.innerHTML += `<option value="${r.TrainID}" data-route-id="${r.RouteID}">${r.TrainName} - [${r.SourceCity} to ${r.DestinationCity}]</option>`;
        });

        this.openModal('booking-modal');
    }

    handleBookingTrainChange() {
        const tSelect = document.getElementById('b-train');
        const trainId = parseInt(tSelect.value);
        
        if (!trainId) {
            document.getElementById('booking-train-detail').style.display = 'none';
            return;
        }

        // Find associated route details
        const route = this.routes.find(r => r.TrainID === trainId);
        if (route) {
            document.getElementById('bk-route').textContent = `${route.SourceStation} to ${route.DestinationStation} (${route.Distance} km)`;
            
            // Fetch the available seats from our local trains store
            const train = this.trains.find(tr => tr.TrainID === trainId);
            const availSeats = train ? train.AvailableSeats : 100;
            document.getElementById('bk-seats').textContent = `${availSeats} seats left`;
            
            // Unit Price is distance * $2.50 per seat
            const unitPrice = route.Distance * 2.50;
            document.getElementById('bk-price').textContent = `$${unitPrice.toFixed(2)} per ticket`;
            
            document.getElementById('booking-train-detail').style.display = 'block';
            this.calculateBookingFare();
        }
    }

    calculateBookingFare() {
        const tSelect = document.getElementById('b-train');
        const trainId = parseInt(tSelect.value);
        const seats = parseInt(document.getElementById('b-seats').value) || 1;
        
        if (!trainId) return;
        
        const route = this.routes.find(r => r.TrainID === trainId);
        if (route) {
            const calculatedFare = route.Distance * 2.50 * seats;
            document.getElementById('bk-calc-fare-label').textContent = `$${calculatedFare.toFixed(2)}`;
            document.getElementById('b-payment').value = calculatedFare.toFixed(2);
        }
    }

    async saveBooking(e) {
        e.preventDefault();
        const trainSelect = document.getElementById('b-train');
        const trainId = parseInt(trainSelect.value);
        const passengerId = parseInt(document.getElementById('b-passenger').value);
        const seats = parseInt(document.getElementById('b-seats').value);
        const date = document.getElementById('b-date').value;
        const payment = parseFloat(document.getElementById('b-payment').value);

        if (!passengerId || !trainId) {
            this.showToast('Please select passenger and train itinerary.', 'error');
            return;
        }

        // Check available seats count
        const route = this.routes.find(r => r.TrainID === trainId);
        const train = this.trains.find(tr => tr.TrainID === trainId);
        const availSeats = train ? train.AvailableSeats : 100;

        if (seats > availSeats) {
            this.showToast(`Operation rejected. Seats requested (${seats}) exceeds available train capacity (${availSeats}).`, 'error');
            return;
        }

        const bookingPayload = {
            PassengerID: passengerId,
            TrainID: trainId,
            SeatsBooked: seats,
            JourneyDate: date,
            PaymentAmount: payment
        };

        try {
            const res = await fetch('/api/bookings/book', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(bookingPayload)
            });
            const data = await res.json();
            
            if (data.success) {
                this.showToast(data.message, 'success');
                this.closeModal('booking-modal');
                this.loadBookings();
                
                // Pre-update local lists
                this.loadTrains(); 
                
                // Show the ticket voucher immediately!
                this.showTicketVoucher(data.BookingID);
            } else {
                this.showToast(data.error || 'Booking Transaction was rolled back.', 'error');
            }
        } catch (err) {
            this.showToast('SQL Transaction rolled back due to database constraint violation.', 'error');
        }
    }

    cancelBooking(id) {
        this.openConfirmDialog(
            "Cancel booking ticket? This will trigger a ROLLBACK transaction refunding payments and restoring seats in SQL Server.",
            async () => {
                try {
                    const res = await fetch(`/api/bookings/${id}`, { method: 'DELETE' });
                    const data = await res.json();
                    if (data.success) {
                        this.showToast(data.message, 'success');
                        this.loadBookings();
                        this.loadTrains(); // Refresh seat counts
                    } else {
                        this.showToast(data.error || 'Failed to cancel booking.', 'error');
                    }
                } catch (err) {
                    this.showToast('Database rollback/cancellation failed.', 'error');
                }
            }
        );
    }

    // =========================================================================
    // 7. PAYMENTS MANAGEMENT
    // =========================================================================

    async loadPayments() {
        try {
            const res = await fetch('/api/payments');
            this.payments = await res.json();
            this.renderPayments(this.payments);
        } catch (err) {
            this.showToast('Failed to fetch payment logs.', 'error');
        }
    }

    renderPayments(data) {
        const tbody = document.querySelector('#payments-table tbody');
        tbody.innerHTML = '';
        
        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;">No payment transactions recorded.</td></tr>';
            return;
        }
        
        data.forEach(p => {
            const statusBadge = `<span class="badge badge-${p.PaymentStatus.toLowerCase()}">${p.PaymentStatus}</span>`;
            
            // Dropdown to edit status on the fly
            let actionHtml = '';
            if (p.PaymentStatus !== 'Refunded') {
                actionHtml = `
                    <select class="filter-select" style="padding: 5px; font-size:0.75rem;" onchange="app.changePaymentStatus(${p.PaymentID}, this.value)">
                        <option value="Paid" ${p.PaymentStatus === 'Paid' ? 'selected' : ''}>Paid</option>
                        <option value="Pending" ${p.PaymentStatus === 'Pending' ? 'selected' : ''}>Pending</option>
                        <option value="Refunded" ${p.PaymentStatus === 'Refunded' ? 'selected' : ''}>Refunded</option>
                    </select>
                `;
            } else {
                actionHtml = `<span style="font-size:0.8rem; color:var(--text-secondary);">Completed</span>`;
            }

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>#PAY-${p.PaymentID}</td>
                <td><strong>#BK-${p.BookingID}</strong></td>
                <td><strong>${p.PassengerName}</strong></td>
                <td>${p.TrainName}</td>
                <td><strong>$${p.Amount.toFixed(2)}</strong></td>
                <td>${p.PaymentDate}</td>
                <td>${statusBadge}</td>
                <td style="text-align: right;">${actionHtml}</td>
            `;
            tbody.appendChild(tr);
        });
    }

    filterPaymentsTable() {
        const query = document.getElementById('payment-search').value.toLowerCase();
        const status = document.getElementById('payment-status-filter').value;
        
        const filtered = this.payments.filter(p => {
            const matchQuery = p.PassengerName.toLowerCase().includes(query) || p.BookingID.toString().includes(query);
            const matchStatus = status === '' || p.PaymentStatus === status;
            return matchQuery && matchStatus;
        });
        
        this.renderPayments(filtered);
    }

    async changePaymentStatus(id, newStatus) {
        try {
            const res = await fetch(`/api/payments/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ PaymentStatus: newStatus })
            });
            const data = await res.json();
            if (data.success) {
                this.showToast(data.message, 'success');
                this.loadPayments();
            } else {
                this.showToast(data.error || 'Failed to update payment status.', 'error');
            }
        } catch (err) {
            this.showToast('Network error updating payment.', 'error');
        }
    }

    // =========================================================================
    // 8. TICKET VOUCHER PREVIEW & PRINT
    // =========================================================================

    async showTicketVoucher(bookingId) {
        try {
            const res = await fetch(`/api/tickets/booking/${bookingId}`);
            const tickets = await res.json();
            
            if (tickets.length === 0) {
                this.showToast('No ticket records generated for this booking.', 'error');
                return;
            }
            
            const first = tickets[0];
            const seatsList = tickets.map(t => t.SeatNumber).join(', ');
            
            // Build printable layout html
            const printBox = document.getElementById('print-area');
            printBox.innerHTML = `
                <div class="ticket-print-box">
                    <div class="ticket-header">
                        <div class="ticket-title">RAIL<span>SPHERE</span></div>
                        <div style="text-align:right;">
                            <div style="font-weight:700; font-size:0.9rem;">E-TICKET BOARDING PASS</div>
                            <div style="font-family:'Courier New', monospace; font-size:0.8rem;">Ref: #BK-${first.BookingID}</div>
                        </div>
                    </div>
                    
                    <div class="ticket-grid">
                        <div class="ticket-field">
                            <div class="ticket-label">Passenger Name</div>
                            <div class="ticket-value">${first.PassengerName}</div>
                        </div>
                        <div class="ticket-field">
                            <div class="ticket-label">CNIC Identity</div>
                            <div class="ticket-value">${first.CNIC}</div>
                        </div>
                        <div class="ticket-field">
                            <div class="ticket-label">Train Assignment</div>
                            <div class="ticket-value">${first.TrainName}</div>
                        </div>
                        <div class="ticket-field">
                            <div class="ticket-label">Journey Date</div>
                            <div class="ticket-value" style="color: #e5b80b;">${first.JourneyDate}</div>
                        </div>
                        <div class="ticket-field" style="grid-column: span 2;">
                            <div class="ticket-label">Itinerary Route Map</div>
                            <div class="ticket-value">${first.SourceStation || 'N/A'} (${first.SourceCity || ''}) <i class="fa-solid fa-arrow-right"></i> ${first.DestinationStation || 'N/A'} (${first.DestinationCity || ''})</div>
                        </div>
                        <div class="ticket-field">
                            <div class="ticket-label">Assigned Seat Number(s)</div>
                            <div class="ticket-value" style="letter-spacing:1px; color:#0a192f;">${seatsList}</div>
                        </div>
                        <div class="ticket-field">
                            <div class="ticket-label">Total Fare Paid</div>
                            <div class="ticket-value">$${first.TotalFare.toFixed(2)}</div>
                        </div>
                    </div>
                    
                    <div class="ticket-footer">
                        <div class="ticket-barcode">*RS-${first.BookingID}-${first.CNIC.substr(0,5)}*</div>
                        <div style="margin-top: 10px;">Please present this boarding pass voucher 30 minutes prior to departure. Thank you for riding with Railsphere.</div>
                    </div>
                </div>
            `;
            
            this.openModal('ticket-modal');
        } catch (err) {
            this.showToast('Error displaying ticket voucher.', 'error');
        }
    }

    printTicket() {
        const printContent = document.getElementById('print-area').innerHTML;
        const originalContent = document.body.innerHTML;
        
        // Set document to white for printing
        const win = window.open('', '_blank');
        win.document.write(`
            <html>
            <head>
                <title>Print Boarding Pass - Railsphere</title>
                <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
                <style>
                    body { background: white; color: black; padding: 20px; font-family: 'Segoe UI', Roboto, sans-serif; }
                    .ticket-print-box { border: 3px dashed #000; padding: 30px; max-width: 600px; margin: auto; }
                    .ticket-header { border-bottom: 2px solid #000; padding-bottom: 10px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
                    .ticket-title { font-size: 1.8rem; font-weight: bold; }
                    .ticket-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 20px; }
                    .ticket-field { border-bottom: 1px solid #ccc; padding-bottom: 5px; }
                    .ticket-label { font-size: 0.75rem; color: #555; text-transform: uppercase; font-weight: bold; }
                    .ticket-value { font-size: 1.1rem; font-weight: bold; }
                    .ticket-footer { border-top: 1px solid #ccc; padding-top: 15px; text-align: center; font-size: 0.75rem; }
                    .ticket-barcode { font-family: monospace; letter-spacing: 5px; font-size: 1.2rem; margin-top: 5px; font-weight: bold; }
                </style>
            </head>
            <body onload="window.print(); window.close();">
                ${printContent}
            </body>
            </html>
        `);
        win.document.close();
    }

    // =========================================================================
    // 9. REPORTS AND STATISTICAL SQL QUERY RUNNERS
    // =========================================================================

    async loadReportData() {
        const table = document.getElementById('report-viewer-table');
        const thead = table.querySelector('thead');
        const tbody = table.querySelector('tbody');
        const titleLabel = document.getElementById('report-title-label');
        
        thead.innerHTML = '';
        tbody.innerHTML = '<tr><td style="text-align:center;">Running SQL queries...</td></tr>';
        
        let url = '';
        let headers = [];
        let rowKeys = [];
        
        switch (this.activeReport) {
            case 'passenger-booking':
                titleLabel.innerHTML = '<i class="fa-solid fa-file-invoice"></i> Passenger Journey Details (View)';
                url = '/api/reports/passenger-booking';
                headers = ['Booking ID', 'Passenger', 'CNIC', 'Train Unit', 'Source', 'Destination', 'Seats', 'Fare', 'Status', 'Date'];
                rowKeys = ['BookingID', 'PassengerName', 'CNIC', 'TrainName', 'Source', 'Destination', 'SeatsBooked', 'TotalFare', 'PaymentStatus', 'BookingDate'];
                break;
            case 'train-revenue':
                titleLabel.innerHTML = '<i class="fa-solid fa-coins"></i> Train Revenue Ledger (AGGREGATES)';
                url = '/api/reports/train-revenue';
                headers = ['Train ID', 'Train Name', 'Reservations Count', 'Total Tickets Sold', 'Revenue Generated ($)', 'Fleet Status'];
                rowKeys = ['TrainID', 'TrainName', 'TotalBookings', 'TotalSeatsSold', 'RevenueGenerated', 'TrainStatus'];
                break;
            case 'most-popular':
                titleLabel.innerHTML = '<i class="fa-solid fa-crown"></i> Most Booked Train (SUBQUERY)';
                url = '/api/reports/most-popular';
                headers = ['Train ID', 'Train Name', 'Total Bookings Count', 'Booked Seats Capacity'];
                rowKeys = ['TrainID', 'TrainName', 'TotalBookingCount', 'OccupiedSeats'];
                break;
            case 'available-seats':
                titleLabel.innerHTML = '<i class="fa-solid fa-circle-check"></i> Active Fleet & Seats (COMPUTED PERCENTAGE)';
                url = '/api/reports/available-seats';
                headers = ['Train Name', 'Assigned Route', 'Total capacity', 'Seats Available', 'Availability Percentage'];
                rowKeys = ['TrainName', 'RouteName', 'TotalSeats', 'AvailableSeats', 'AvailablePercentage'];
                break;
            case 'payment-status':
                titleLabel.innerHTML = '<i class="fa-solid fa-chart-line-up"></i> Payments Above Avg Booking Fare (SUBQUERY)';
                url = '/api/reports/payment-status';
                headers = ['Booking ID', 'Passenger', 'Train Unit', 'Fare Quote ($)', 'Amount Deposited ($)', 'Transaction Status', 'Timestamp'];
                rowKeys = ['BookingID', 'PassengerName', 'TrainName', 'TotalFare', 'AmountPaid', 'PaymentStatus', 'PaymentDate'];
                break;
        }

        try {
            const res = await fetch(url);
            const data = await res.json();
            
            this.currentReportData = data; // Cache for CSV download
            
            // Build header
            let headerRow = '<tr>';
            headers.forEach(h => headerRow += `<th>${h}</th>`);
            headerRow += '</tr>';
            thead.innerHTML = headerRow;
            
            // Build rows
            tbody.innerHTML = '';
            if (data.length === 0) {
                tbody.innerHTML = `<tr><td colspan="${headers.length}" style="text-align:center;">No reports logs found.</td></tr>`;
                return;
            }
            
            data.forEach(row => {
                let trStr = '<tr>';
                rowKeys.forEach(k => {
                    let val = row[k];
                    if (val === null || val === undefined) val = 'N/A';
                    
                    // Style specific fields
                    if (k === 'BookingID') {
                        trStr += `<td><strong>#BK-${val}</strong></td>`;
                    } else if (k === 'RevenueGenerated' || k === 'TotalFare' || k === 'AmountPaid') {
                        trStr += `<td><strong>$${parseFloat(val).toFixed(2)}</strong></td>`;
                    } else if (k === 'PaymentStatus' || k === 'TrainStatus') {
                        const styleClass = val.toLowerCase();
                        trStr += `<td><span class="badge badge-${styleClass}">${val}</span></td>`;
                    } else if (k === 'AvailablePercentage') {
                        trStr += `<td><strong>${val}%</strong></td>`;
                    } else {
                        trStr += `<td>${val}</td>`;
                    }
                });
                trStr += '</tr>';
                tbody.innerHTML += trStr;
            });
        } catch (err) {
            tbody.innerHTML = '<tr><td style="text-align:center; color:var(--danger);">Failed to query database report.</td></tr>';
        }
    }

    async loadRevenueByDatesReport() {
        const start = document.getElementById('sp-start-date').value;
        const end = document.getElementById('sp-end-date').value;
        
        if (!start || !end) {
            this.showToast('Please provide valid date filters.', 'error');
            return;
        }

        const table = document.getElementById('report-viewer-table');
        const thead = table.querySelector('thead');
        const tbody = table.querySelector('tbody');
        const titleLabel = document.getElementById('report-title-label');
        
        titleLabel.innerHTML = `<i class="fa-solid fa-calendar-days"></i> Stored Proc Range Revenue Report (${start} to ${end})`;
        thead.innerHTML = '';
        tbody.innerHTML = '<tr><td style="text-align:center;">Executing usp_GenerateRevenueReport Stored Procedure...</td></tr>';

        try {
            const res = await fetch('/api/reports/revenue-by-dates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ start_date: start, end_date: end })
            });
            const data = await res.json();
            
            this.currentReportData = data;
            
            const headers = ['Train ID', 'Train Name', 'Booking Count', 'Tickets Sold', 'Revenue Generated ($)', 'Cancelled Count'];
            const rowKeys = ['TrainID', 'TrainName', 'TotalBookings', 'TotalSeatsSold', 'TotalAmountCollected', 'CancelledBookingsCount'];
            
            let headerRow = '<tr>';
            headers.forEach(h => headerRow += `<th>${h}</th>`);
            headerRow += '</tr>';
            thead.innerHTML = headerRow;
            
            tbody.innerHTML = '';
            if (data.length === 0) {
                tbody.innerHTML = `<tr><td colspan="${headers.length}" style="text-align:center;">No revenue logs in this date range.</td></tr>`;
                return;
            }
            
            data.forEach(row => {
                let trStr = '<tr>';
                rowKeys.forEach(k => {
                    let val = row[k];
                    if (k === 'TotalAmountCollected') {
                        trStr += `<td><strong>$${parseFloat(val).toFixed(2)}</strong></td>`;
                    } else if (k === 'TrainName') {
                        trStr += `<td><strong>${val}</strong></td>`;
                    } else {
                        trStr += `<td>${val}</td>`;
                    }
                });
                trStr += '</tr>';
                tbody.innerHTML += trStr;
            });
            
            this.showToast('Stored Procedure executed successfully.', 'success');
        } catch (err) {
            tbody.innerHTML = '<tr><td style="text-align:center; color:var(--danger);">Execution of Stored Procedure failed.</td></tr>';
        }
    }

    downloadReportCSV() {
        if (!this.currentReportData || this.currentReportData.length === 0) {
            this.showToast('No report data to download.', 'error');
            return;
        }
        
        const headers = Object.keys(this.currentReportData[0]);
        let csvContent = "data:text/csv;charset=utf-8,";
        
        // Header row
        csvContent += headers.join(",") + "\n";
        
        // Data rows
        this.currentReportData.forEach(row => {
            const rowStr = headers.map(h => {
                let cell = row[h];
                if (cell === null || cell === undefined) cell = '';
                // Escape quotes
                cell = cell.toString().replace(/"/g, '""');
                return `"${cell}"`;
            }).join(",");
            csvContent += rowStr + "\n";
        });
        
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `railsphere_${this.activeReport}_report.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        this.showToast('CSV report generated and downloaded.', 'success');
    }

    async resetDatabase() {
        this.openConfirmDialog(
            "CRITICAL OPERATION: Resetting the database will drop all active reservation tables, rebuild the 3NF schema structure, re-verify triggers/SPs and restore initial SEED records. Proceed?",
            async () => {
                try {
                    const res = await fetch('/api/db/reset', { method: 'POST' });
                    const data = await res.json();
                    
                    if (data.success) {
                        this.showToast(data.message, 'success');
                        
                        // Force refresh active page
                        this.fetchModuleData(this.activeModule);
                        
                        // Go to dashboard
                        this.switchTab('dashboard');
                    } else {
                        this.showToast(data.error || 'Failed to re-initialize database.', 'error');
                    }
                } catch (err) {
                    this.showToast('Critical database setup execution failed.', 'error');
                }
            }
        );
    }
}

// Instantiate App
const app = new RailsphereApp();
window.app = app;
