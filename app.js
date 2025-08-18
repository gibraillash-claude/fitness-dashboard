class FitnessDashboard {
    constructor() {
        this.activities = JSON.parse(localStorage.getItem('fitnessActivities')) || [];
        this.goals = JSON.parse(localStorage.getItem('fitnessGoals')) || [];
        this.chart = null;
        this.recognition = null;
        this.apiStatus = {
            strava: { configured: false, authenticated: false },
            vesync: { configured: false, authenticated: false },
            openai: { configured: false }
        };
        
        // Debug: Log all activities at startup
        console.log('Dashboard initialized with activities:', this.activities.length);
        console.log('All activities:', this.activities);
        const runningActivities = this.activities.filter(a => a.type === 'running');
        console.log('Running activities found:', runningActivities.length);
        console.log('Running activities details:', runningActivities);
        
        this.initializeApp();
        
        // Make debug function globally available
        window.debugChart = () => this.debugRunningChart();
    }

    initializeApp() {
        this.checkAPIStatus();
        this.setupEventListeners();
        this.initializeChart();
        this.updateStats();
        this.renderRecentActivities();
        this.renderGoals();
        this.setupVoiceRecognition();
        this.loadStravaData();
        this.loadVeSyncData();
    }

    setupEventListeners() {
        // Quick action buttons
        document.querySelectorAll('.action-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const type = e.target.dataset.type;
                this.openModal(type);
            });
        });

        // Modal controls
        document.querySelector('.close').addEventListener('click', () => {
            this.closeModal();
        });

        document.querySelector('.close-voice').addEventListener('click', () => {
            this.closeVoiceModal();
        });


        // Form submission
        document.getElementById('activityForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.saveActivity();
        });

        document.getElementById('goalForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.saveGoal();
        });

        // Intensity slider
        document.getElementById('intensity').addEventListener('input', (e) => {
            document.getElementById('intensityValue').textContent = e.target.value;
        });


        // Voice button
        document.getElementById('voiceBtn').addEventListener('click', () => {
            this.openVoiceModal();
        });

        // Integration buttons
        document.getElementById('connectStrava').addEventListener('click', () => {
            this.connectStrava();
        });

        document.getElementById('connectVeSync').addEventListener('click', () => {
            this.connectVeSync();
        });

        document.getElementById('generateInsights').addEventListener('click', () => {
            this.generateAIInsights();
        });

        document.getElementById('startVoice').addEventListener('click', () => {
            this.toggleVoiceRecognition();
        });

        // Goals tabs
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const modal = e.target.closest('.modal');
                if (modal.id === 'goalsModal') {
                    this.switchGoalsTab(e.target.dataset.tab);
                } else if (modal.id === 'dataModal') {
                    this.switchDataTab(e.target.dataset.tab);
                }
            });
        });

        // Data management buttons
        document.getElementById('exportJSON').addEventListener('click', () => {
            this.exportData('json');
        });

        document.getElementById('exportCSV').addEventListener('click', () => {
            this.exportData('csv');
        });

        document.getElementById('selectFileBtn').addEventListener('click', () => {
            document.getElementById('importFile').click();
        });

        document.getElementById('importFile').addEventListener('change', (e) => {
            this.handleFileSelect(e);
        });

        document.getElementById('importBtn').addEventListener('click', () => {
            this.importData();
        });

        document.getElementById('clearDataBtn').addEventListener('click', () => {
            this.clearAllData();
        });

        // Chart tabs
        document.querySelectorAll('.chart-tab').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.switchChart(e.target.dataset.chart);
            });
        });

        // Running tabs
        document.querySelectorAll('.sub-tab').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (e.target.dataset.period) {
                    this.switchRunningPeriod(e.target.dataset.period);
                }
            });
        });

        // Close modals on outside click
        window.addEventListener('click', (e) => {
            if (e.target.classList.contains('modal')) {
                e.target.style.display = 'none';
            }
        });
    }

    openModal(type) {
        const modal = document.getElementById('logModal');
        const title = document.getElementById('modalTitle');
        const activityType = document.getElementById('activityType');
        const distanceGroup = document.getElementById('distanceGroup');
        const weightGroup = document.getElementById('weightGroup');

        // Reset form
        document.getElementById('activityForm').reset();
        document.getElementById('intensityValue').textContent = '5';

        // Set activity type
        activityType.value = type;
        title.textContent = `Log ${type.charAt(0).toUpperCase() + type.slice(1)}`;

        // Show/hide relevant fields
        distanceGroup.style.display = type === 'running' ? 'block' : 'none';
        weightGroup.style.display = type === 'weight' ? 'block' : 'none';

        modal.style.display = 'block';
    }

    closeModal() {
        document.getElementById('logModal').style.display = 'none';
    }

    openVoiceModal() {
        document.getElementById('voiceModal').style.display = 'block';
    }

    closeVoiceModal() {
        document.getElementById('voiceModal').style.display = 'none';
        this.stopVoiceRecognition();
    }


    saveActivity() {
        const formData = new FormData(document.getElementById('activityForm'));
        const activity = {
            id: Date.now(),
            type: document.getElementById('activityType').value,
            duration: parseInt(document.getElementById('duration').value),
            intensity: parseInt(document.getElementById('intensity').value),
            notes: document.getElementById('notes').value,
            date: new Date().toISOString(),
            timestamp: Date.now()
        };

        // Add type-specific fields
        if (activity.type === 'running') {
            activity.distance = parseFloat(document.getElementById('distance').value) || 0;
        }

        if (activity.type === 'weight') {
            activity.weight = parseFloat(document.getElementById('weight').value) || 0;
        }

        console.log('Saving new activity:', activity);
        this.activities.unshift(activity);
        this.saveToStorage();
        this.updateStats();
        this.renderRecentActivities();
        this.renderGoals();
        this.updateChart();
        
        // If this is a running entry, explicitly update running chart
        if (activity.type === 'running') {
            console.log('New running activity added, updating running chart');
            this.updateRunningChart();
        }
        
        this.closeModal();

        // If this is a weight entry and VeSync is connected, refresh VeSync data
        if (activity.type === 'weight' && this.apiStatus.vesync.authenticated) {
            this.loadVeSyncData();
        }

        this.showNotification(`${activity.type.charAt(0).toUpperCase() + activity.type.slice(1)} logged successfully!`);
    }

    saveGoal() {
        const goal = {
            id: Date.now(),
            type: document.getElementById('goalType').value,
            target: parseFloat(document.getElementById('goalTarget').value),
            deadline: document.getElementById('goalDeadline').value,
            notes: document.getElementById('goalNotes').value,
            createdAt: new Date().toISOString(),
            status: 'active'
        };

        this.goals.unshift(goal);
        this.saveGoalsToStorage();
        this.renderGoals();
        this.renderExistingGoals();
        
        document.getElementById('goalForm').reset();
        this.switchGoalsTab('view');
        
        this.showNotification('Goal created successfully!');
    }

    saveToStorage() {
        localStorage.setItem('fitnessActivities', JSON.stringify(this.activities));
    }

    saveGoalsToStorage() {
        localStorage.setItem('fitnessGoals', JSON.stringify(this.goals));
    }

    updateStats() {
        const now = new Date();
        const weekStart = new Date(now.setDate(now.getDate() - now.getDay()));
        
        // Weekly workouts
        const weeklyWorkouts = this.activities.filter(activity => {
            const activityDate = new Date(activity.date);
            return activityDate >= weekStart && 
                   (activity.type === 'exercise' || activity.type === 'running');
        }).length;

        // Total distance
        const totalDistance = this.activities
            .filter(activity => activity.type === 'running')
            .reduce((total, activity) => total + (activity.distance || 0), 0);

        // Average sleep
        const sleepActivities = this.activities
            .filter(activity => activity.type === 'sleep')
            .slice(0, 7); // Last 7 entries
        const avgSleep = sleepActivities.length > 0 
            ? sleepActivities.reduce((total, activity) => total + activity.duration, 0) / sleepActivities.length / 60
            : 0;

        // Current weight
        const weightActivity = this.activities.find(activity => activity.type === 'weight');
        const currentWeight = weightActivity ? weightActivity.weight : '-';

        // Update UI
        document.getElementById('weeklyWorkouts').textContent = weeklyWorkouts;
        document.getElementById('totalDistance').textContent = totalDistance.toFixed(1);
        document.getElementById('avgSleep').textContent = avgSleep.toFixed(1);
        document.getElementById('currentWeight').textContent = currentWeight;
    }

    renderRecentActivities() {
        const activityList = document.getElementById('activityList');
        const recentActivities = this.activities.slice(0, 5);

        if (recentActivities.length === 0) {
            activityList.innerHTML = '<p style="text-align: center; color: #6b7280;">No activities logged yet. Start by clicking an action above!</p>';
            return;
        }

        activityList.innerHTML = recentActivities.map(activity => {
            const date = new Date(activity.date);
            const timeAgo = this.getTimeAgo(date);
            
            let details = `${activity.duration} min`;
            if (activity.distance) details += ` • ${activity.distance} mi`;
            if (activity.weight) details += ` • ${activity.weight} lbs`;
            if (activity.intensity) details += ` • Intensity ${activity.intensity}/10`;

            return `
                <div class="activity-item">
                    <div class="activity-info">
                        <div class="activity-type">${activity.type.charAt(0).toUpperCase() + activity.type.slice(1)}</div>
                        <div class="activity-details">${details}</div>
                        ${activity.notes ? `<div class="activity-details">"${activity.notes}"</div>` : ''}
                    </div>
                    <div class="activity-time">${timeAgo}</div>
                </div>
            `;
        }).join('');
    }

    renderGoals() {
        const goalsList = document.getElementById('goalsList');
        const activeGoals = this.goals.filter(goal => goal.status === 'active').slice(0, 3);

        if (activeGoals.length === 0) {
            goalsList.innerHTML = '<p style="text-align: center; color: #6b7280;">No active goals. Click the Goals button to create one!</p>';
            return;
        }

        goalsList.innerHTML = activeGoals.map(goal => {
            const progress = this.calculateGoalProgress(goal);
            const status = this.getGoalStatus(goal, progress);
            const daysLeft = this.getDaysUntilDeadline(goal.deadline);
            
            return `
                <div class="goal-item">
                    <div class="goal-header">
                        <div class="goal-type">${this.getGoalTypeLabel(goal.type)}</div>
                        <div class="goal-status ${status}">${status.charAt(0).toUpperCase() + status.slice(1)}</div>
                    </div>
                    <div class="goal-progress">
                        <div class="goal-progress-bar">
                            <div class="goal-progress-fill" style="width: ${Math.min(progress, 100)}%"></div>
                        </div>
                    </div>
                    <div class="goal-details">
                        <span>${progress.toFixed(1)}% complete (${this.getCurrentValue(goal)} / ${goal.target})</span>
                        <span>${daysLeft > 0 ? `${daysLeft} days left` : 'Overdue'}</span>
                    </div>
                </div>
            `;
        }).join('');
    }

    renderExistingGoals() {
        const existingGoals = document.getElementById('existingGoals');
        
        if (this.goals.length === 0) {
            existingGoals.innerHTML = '<p style="text-align: center; color: #6b7280; padding: 40px;">No goals created yet. Switch to the "Add Goal" tab to create your first goal!</p>';
            return;
        }

        existingGoals.innerHTML = this.goals.map(goal => {
            const progress = this.calculateGoalProgress(goal);
            const status = this.getGoalStatus(goal, progress);
            const daysLeft = this.getDaysUntilDeadline(goal.deadline);
            
            return `
                <div class="goal-item">
                    <div class="goal-header">
                        <div class="goal-type">${this.getGoalTypeLabel(goal.type)}</div>
                        <div class="goal-status ${status}">${status.charAt(0).toUpperCase() + status.slice(1)}</div>
                    </div>
                    <div class="goal-progress">
                        <div class="goal-progress-bar">
                            <div class="goal-progress-fill" style="width: ${Math.min(progress, 100)}%"></div>
                        </div>
                    </div>
                    <div class="goal-details">
                        <span>${progress.toFixed(1)}% complete (${this.getCurrentValue(goal)} / ${goal.target})</span>
                        <span>${daysLeft > 0 ? `${daysLeft} days left` : 'Overdue'}</span>
                    </div>
                    ${goal.notes ? `<div style="margin-top: 10px; font-style: italic; color: #6b7280;">"${goal.notes}"</div>` : ''}
                </div>
            `;
        }).join('');
    }

    getActivityIcon(type) {
        const icons = {
            exercise: '●',
            running: '●',
            sleep: '●',
            weight: '●'
        };
        return icons[type] || '●';
    }

    getTimeAgo(date) {
        const now = new Date();
        const diffMs = now - date;
        const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
        const diffDays = Math.floor(diffHours / 24);

        if (diffDays > 0) return `${diffDays}d ago`;
        if (diffHours > 0) return `${diffHours}h ago`;
        return 'Just now';
    }

    initializeChart() {
        this.initializeBedtimeChart();
        this.initializeExerciseChart();
        this.initializeWeightChart();
        this.initializeRunningChart();
        this.renderRecentActivitiesGrid();
    }

    initializeBedtimeChart() {
        const ctx = document.getElementById('bedtimeChart').getContext('2d');
        this.bedtimeChart = new Chart(ctx, {
            type: 'scatter',
            data: {
                datasets: [{
                    label: 'Bedtime',
                    data: this.generateBedtimeData(),
                    backgroundColor: '#3b82f6',
                    borderColor: '#3b82f6',
                    pointRadius: 4
                }, {
                    type: 'line',
                    label: 'Trend',
                    data: this.generateBedtimeData(),
                    borderColor: '#3b82f6',
                    backgroundColor: 'transparent',
                    borderWidth: 2,
                    pointRadius: 0,
                    tension: 0.4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { 
                        grid: { color: '#374151' },
                        ticks: { color: '#9ca3af', font: { size: 12 } }
                    },
                    y: { 
                        min: 22, max: 25,
                        grid: { color: '#374151' },
                        ticks: { 
                            color: '#9ca3af', 
                            font: { size: 12 },
                            callback: function(value) {
                                const hour = Math.floor(value);
                                const minute = Math.round((value % 1) * 60);
                                return `${hour}:${minute.toString().padStart(2, '0')}`;
                            }
                        }
                    }
                }
            }
        });
    }

    initializeExerciseChart() {
        const ctx = document.getElementById('exerciseChart').getContext('2d');
        this.exerciseChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: this.getLast7Days(),
                datasets: [
                    { label: 'Squat', data: this.generateExerciseData(), borderColor: '#ef4444', borderWidth: 2, pointRadius: 0, tension: 0.1 },
                    { label: 'Bench', data: this.generateExerciseData(), borderColor: '#f59e0b', borderWidth: 2, pointRadius: 0, tension: 0.1 },
                    { label: 'Deadlift', data: this.generateExerciseData(), borderColor: '#10b981', borderWidth: 2, pointRadius: 0, tension: 0.1 },
                    { label: 'Overhead Press', data: this.generateExerciseData(), borderColor: '#8b5cf6', borderWidth: 2, pointRadius: 0, tension: 0.1 },
                    { label: 'Row', data: this.generateExerciseData(), borderColor: '#3b82f6', borderWidth: 2, pointRadius: 0, tension: 0.1 }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { 
                        grid: { color: '#374151' },
                        ticks: { color: '#9ca3af', font: { size: 12 } }
                    },
                    y: { 
                        min: 120, max: 280,
                        grid: { color: '#374151' },
                        ticks: { color: '#9ca3af', font: { size: 12 } }
                    }
                }
            }
        });
    }

    initializeWeightChart() {
        const ctx = document.getElementById('weightChart').getContext('2d');
        this.weightChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: this.getLast30Days(),
                datasets: [{
                    label: 'Weight',
                    data: this.generateWeightData(),
                    borderColor: '#3b82f6',
                    borderWidth: 3,
                    pointRadius: 4,
                    pointBackgroundColor: '#3b82f6',
                    tension: 0.1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { 
                        grid: { color: '#374151' },
                        ticks: { color: '#9ca3af', font: { size: 12 } }
                    },
                    y: { 
                        grid: { color: '#374151' },
                        ticks: { color: '#9ca3af', font: { size: 12 } }
                    }
                }
            }
        });
        
        // Set dynamic Y-axis after initialization
        this.updateWeightChartScale();
    }

    initializeSleepChart() {
        const ctx = document.getElementById('sleepTimeChart').getContext('2d');
        this.sleepChart = new Chart(ctx, {
            type: 'scatter',
            data: {
                datasets: [{
                    label: 'Sleep Time',
                    data: [],
                    backgroundColor: '#3b82f6',
                    borderColor: '#3b82f6'
                }, {
                    label: 'Trend',
                    data: [],
                    type: 'line',
                    borderColor: '#ef4444',
                    backgroundColor: 'transparent',
                    tension: 0.4
                }]
            },
            options: {
                responsive: true,
                plugins: { title: { display: true, text: 'Sleep Time Tracker' } },
                scales: {
                    y: { 
                        type: 'time',
                        time: { unit: 'hour', displayFormats: { hour: 'h A' } },
                        title: { display: true, text: 'Sleep Time (PM)' }
                    }
                }
            }
        });
    }

    initializeRunningChart() {
        const ctx = document.getElementById('runningTrackerChart').getContext('2d');
        this.runningChart = new Chart(ctx, {
            type: 'bar',
            data: { 
                labels: [], 
                datasets: [{ 
                    label: 'Distance (km)', 
                    data: [], 
                    backgroundColor: '#3b82f6',
                    borderColor: '#1e40af',
                    borderWidth: 1
                }] 
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { 
                    legend: { display: false },
                    title: { display: false }
                },
                scales: { 
                    y: { 
                        beginAtZero: true,
                        title: { display: true, text: 'Distance (km)', color: '#9ca3af' },
                        grid: { color: '#374151' },
                        ticks: { color: '#9ca3af', font: { size: 12 } }
                    },
                    x: {
                        grid: { color: '#374151' },
                        ticks: { color: '#9ca3af', font: { size: 12 } }
                    }
                }
            }
        });
        this.runningPeriod = 'weekly';
        this.updateRunningChart();
    }

    initializeGoalsChart() {
        const ctx = document.getElementById('goalsProgressChart').getContext('2d');
        this.goalsChart = new Chart(ctx, {
            type: 'doughnut',
            data: { labels: [], datasets: [{ data: [], backgroundColor: ['#22c55e', '#ef4444', '#f97316', '#8b5cf6'] }] },
            options: {
                responsive: true,
                plugins: { title: { display: true, text: 'Goals Progress' } }
            }
        });
    }

    updateChart() {
        this.updateOverviewChart();
        this.updateExerciseChart();
        this.updateSleepChart();
        this.updateRunningChart();
        this.updateGoalsChart();
        this.updateWeightChart();
    }

    updateOverviewChart() {
        const weeks = this.getWeeklyData();
        this.overviewChart.data.labels = weeks.map(week => week.label);
        this.overviewChart.data.datasets[0].data = weeks.map(week => week.workouts);
        this.overviewChart.data.datasets[1].data = weeks.map(week => week.distance);
        this.overviewChart.update();
    }

    updateExerciseChart() {
        // Mock data for exercise tracking
        const exercises = ['pushups', 'squats', 'pullups', 'planks', 'burpees'];
        const dates = this.getLast30Days();
        
        this.exerciseChart.data.labels = dates;
        exercises.forEach((exercise, i) => {
            this.exerciseChart.data.datasets[i].data = dates.map(() => 
                Math.floor(Math.random() * 100) + 20
            );
        });
        this.exerciseChart.update();
    }

    updateSleepChart() {
        const sleepData = this.activities
            .filter(a => a.type === 'sleep')
            .slice(-30)
            .map(a => ({
                x: a.date,
                y: new Date('2024-01-01 ' + (22 + Math.random() * 4) + ':' + Math.floor(Math.random() * 60))
            }));
        
        this.sleepChart.data.datasets[0].data = sleepData;
        this.sleepChart.update();
    }

    updateRunningChart() {
        const data = this.runningPeriod === 'weekly' ? this.getWeeklyRunning() : this.getMonthlyRunning();
        this.runningChart.data.labels = data.labels;
        this.runningChart.data.datasets[0].data = data.distances;
        
        // Dynamic Y-axis scaling
        this.updateRunningChartScale(data.distances);
        
        this.runningChart.update();
    }

    updateRunningChartScale(distances) {
        if (!this.runningChart) return;
        
        // Get max distance from the data
        const maxDistance = Math.max(...distances.filter(d => d > 0));
        
        if (maxDistance > 0) {
            // Add 20% padding above max distance, minimum 1km
            const padding = Math.max(maxDistance * 0.2, 1);
            const yMax = maxDistance + padding;
            
            console.log(`Running chart Y-axis: 0 - ${yMax.toFixed(1)} km (max distance: ${maxDistance} km)`);
            
            // Update chart scale
            this.runningChart.options.scales.y.max = yMax;
        } else {
            // No running data - use reasonable default
            this.runningChart.options.scales.y.max = 10;
            console.log('No running data found, using default Y-axis range (0-10 km)');
        }
    }

    updateGoalsChart() {
        const goalProgress = this.goals.map(goal => ({
            label: this.getGoalTypeLabel(goal.type),
            progress: this.calculateGoalProgress(goal)
        }));
        
        this.goalsChart.data.labels = goalProgress.map(g => g.label);
        this.goalsChart.data.datasets[0].data = goalProgress.map(g => g.progress);
        this.goalsChart.update();
    }

    updateWeightChart() {
        if (this.weightChart) {
            const weightData = this.generateWeightData();
            this.weightChart.data.datasets[0].data = weightData;
            this.updateWeightChartScale();
            this.weightChart.update();
        }
    }

    updateWeightChartScale() {
        if (!this.weightChart) return;
        
        // Get all weight values from activities
        const weightValues = this.activities
            .filter(a => a.type === 'weight' && a.weight)
            .map(a => a.weight)
            .filter(w => w > 0);
        
        if (weightValues.length > 0) {
            const minWeight = Math.min(...weightValues);
            const maxWeight = Math.max(...weightValues);
            
            // Add padding around the range (5 lbs buffer)
            const padding = 5;
            const yMin = Math.max(0, minWeight - padding);
            const yMax = maxWeight + padding;
            
            console.log(`Weight range: ${minWeight} - ${maxWeight} lbs, chart Y-axis: ${yMin} - ${yMax}`);
            
            // Update chart scale
            this.weightChart.options.scales.y.min = yMin;
            this.weightChart.options.scales.y.max = yMax;
        } else {
            // No weight data - use reasonable defaults
            this.weightChart.options.scales.y.min = 100;
            this.weightChart.options.scales.y.max = 200;
            console.log('No weight data found, using default Y-axis range');
        }
    }

    getWeeklyData() {
        const weeks = [];
        const now = new Date();
        
        for (let i = 6; i >= 0; i--) {
            const weekStart = new Date(now);
            weekStart.setDate(now.getDate() - (i * 7) - now.getDay());
            const weekEnd = new Date(weekStart);
            weekEnd.setDate(weekStart.getDate() + 6);
            
            const weekActivities = this.activities.filter(activity => {
                const activityDate = new Date(activity.date);
                return activityDate >= weekStart && activityDate <= weekEnd;
            });
            
            const workouts = weekActivities.filter(a => a.type === 'exercise' || a.type === 'running').length;
            const distance = weekActivities
                .filter(a => a.type === 'running')
                .reduce((total, a) => total + (a.distance || 0), 0);
            
            weeks.push({
                label: `${weekStart.getMonth() + 1}/${weekStart.getDate()}`,
                workouts,
                distance
            });
        }
        
        return weeks;
    }

    setupVoiceRecognition() {
        if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            this.recognition = new SpeechRecognition();
            
            this.recognition.continuous = false;
            this.recognition.interimResults = false;
            this.recognition.lang = 'en-US';
            
            this.recognition.onstart = () => {
                document.getElementById('voiceStatus').textContent = 'Listening...';
                document.getElementById('startVoice').textContent = '🔴 Stop';
                document.getElementById('startVoice').classList.add('recording');
            };
            
            this.recognition.onresult = (event) => {
                const transcript = event.results[0][0].transcript;
                document.getElementById('voiceTranscript').textContent = transcript;
                this.processVoiceCommand(transcript);
            };
            
            this.recognition.onerror = (event) => {
                document.getElementById('voiceStatus').textContent = `Error: ${event.error}`;
                this.stopVoiceRecognition();
            };
            
            this.recognition.onend = () => {
                this.stopVoiceRecognition();
            };
        } else {
            document.getElementById('voiceBtn').style.display = 'none';
        }
    }

    toggleVoiceRecognition() {
        if (this.recognition) {
            if (document.getElementById('startVoice').classList.contains('recording')) {
                this.stopVoiceRecognition();
            } else {
                this.startVoiceRecognition();
            }
        }
    }

    startVoiceRecognition() {
        if (this.recognition) {
            document.getElementById('voiceTranscript').textContent = '';
            this.recognition.start();
        }
    }

    stopVoiceRecognition() {
        if (this.recognition) {
            this.recognition.stop();
            document.getElementById('voiceStatus').textContent = 'Click to start speaking...';
            document.getElementById('startVoice').textContent = '🎤 Start';
            document.getElementById('startVoice').classList.remove('recording');
        }
    }

    processVoiceCommand(transcript) {
        // Send to ChatGPT API for processing
        this.sendToChatGPT(transcript).then(response => {
            this.processGPTResponse(response, transcript);
        }).catch(error => {
            console.error('Error processing voice command:', error);
            this.showNotification('Error processing voice command');
        });
        
        setTimeout(() => {
            this.closeVoiceModal();
        }, 2000);
    }

    async sendToChatGPT(transcript) {
        try {
            const response = await fetch('/api/chatgpt/voice', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ text: transcript })
            });

            if (!response.ok) {
                throw new Error('Failed to process voice input');
            }

            const data = await response.json();
            return {
                type: 'processed',
                content: data.processed_text,
                original: data.original_text
            };
        } catch (error) {
            console.error('Error sending to ChatGPT:', error);
            return {
                type: 'error',
                content: 'Failed to process voice input',
                original: transcript
            };
        }
    }

    processGPTResponse(response, originalTranscript) {
        switch(response.type) {
            case 'note':
                this.addNote(response.content);
                this.showNotification('Note added');
                break;
            case 'reminder':
                this.addReminder(response.content, response.time);
                this.showNotification('Reminder set');
                break;
            case 'goal':
                this.addGoal(response.content, response.target);
                this.showNotification('Goal created');
                break;
            default:
                this.showNotification('Voice command processed');
        }
    }

    addNote(content) {
        // Add note functionality
        console.log('Note added:', content);
    }

    addReminder(content, time) {
        // Add reminder functionality
        console.log('Reminder set:', content, time);
    }

    addGoal(content, target) {
        // Add goal functionality
        console.log('Goal created:', content, target);
    }

    processRunningCommand(command) {
        const duration = this.extractNumber(command, ['minute', 'min']);
        const distance = this.extractNumber(command, ['mile', 'mi', 'k', 'km']);
        
        if (duration) {
            const activity = {
                id: Date.now(),
                type: 'running',
                duration: duration,
                intensity: 5,
                distance: distance || 0,
                notes: `Voice: "${command}"`,
                date: new Date().toISOString(),
                timestamp: Date.now()
            };
            
            this.activities.unshift(activity);
            this.saveToStorage();
            this.updateStats();
            this.renderRecentActivities();
            this.updateChart();
            
            this.showNotification(`Running logged: ${duration} min${distance ? `, ${distance} mi` : ''}`);
        }
    }

    processExerciseCommand(command) {
        const duration = this.extractNumber(command, ['minute', 'min']);
        
        if (duration) {
            const activity = {
                id: Date.now(),
                type: 'exercise',
                duration: duration,
                intensity: 5,
                notes: `Voice: "${command}"`,
                date: new Date().toISOString(),
                timestamp: Date.now()
            };
            
            this.activities.unshift(activity);
            this.saveToStorage();
            this.updateStats();
            this.renderRecentActivities();
            this.updateChart();
            
            this.showNotification(`Exercise logged: ${duration} min`);
        }
    }

    processSleepCommand(command) {
        const hours = this.extractNumber(command, ['hour', 'hr']);
        const duration = hours ? hours * 60 : this.extractNumber(command, ['minute', 'min']);
        
        if (duration) {
            const activity = {
                id: Date.now(),
                type: 'sleep',
                duration: duration,
                intensity: 5,
                notes: `Voice: "${command}"`,
                date: new Date().toISOString(),
                timestamp: Date.now()
            };
            
            this.activities.unshift(activity);
            this.saveToStorage();
            this.updateStats();
            this.renderRecentActivities();
            
            this.showNotification(`Sleep logged: ${duration} min`);
        }
    }

    processWeightCommand(command) {
        const weight = this.extractNumber(command, ['pound', 'lb', 'kg']);
        
        if (weight) {
            const activity = {
                id: Date.now(),
                type: 'weight',
                duration: 1,
                intensity: 1,
                weight: weight,
                notes: `Voice: "${command}"`,
                date: new Date().toISOString(),
                timestamp: Date.now()
            };
            
            this.activities.unshift(activity);
            this.saveToStorage();
            this.updateStats();
            this.renderRecentActivities();
            
            this.showNotification(`Weight logged: ${weight} lbs`);
        }
    }

    extractNumber(text, keywords) {
        const words = text.split(' ');
        for (let i = 0; i < words.length; i++) {
            const num = parseFloat(words[i]);
            if (!isNaN(num)) {
                // Check if next word is a relevant keyword
                if (i + 1 < words.length && keywords.some(keyword => words[i + 1].includes(keyword))) {
                    return num;
                }
                // Or if previous word contains the keyword
                if (i > 0 && keywords.some(keyword => words[i - 1].includes(keyword))) {
                    return num;
                }
            }
        }
        return null;
    }

    showNotification(message) {
        // Create notification element
        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: #10b981;
            color: white;
            padding: 15px 20px;
            border-radius: 8px;
            box-shadow: 0 4px 15px rgba(0,0,0,0.2);
            z-index: 10000;
            font-size: 14px;
            max-width: 300px;
        `;
        notification.textContent = message;
        
        document.body.appendChild(notification);
        
        // Remove after 3 seconds
        setTimeout(() => {
            notification.remove();
        }, 3000);
    }

    calculateGoalProgress(goal) {
        const currentValue = this.getCurrentValue(goal);
        return Math.min((currentValue / goal.target) * 100, 100);
    }

    getCurrentValue(goal) {
        const now = new Date();
        const goalCreated = new Date(goal.createdAt);
        
        switch (goal.type) {
            case 'workout_frequency':
                const weekStart = new Date(now);
                weekStart.setDate(now.getDate() - now.getDay());
                return this.activities.filter(activity => {
                    const activityDate = new Date(activity.date);
                    return activityDate >= weekStart && 
                           (activity.type === 'exercise' || activity.type === 'running');
                }).length;
                
            case 'running_distance':
                const weekStartRunning = new Date(now);
                weekStartRunning.setDate(now.getDate() - now.getDay());
                return this.activities
                    .filter(activity => {
                        const activityDate = new Date(activity.date);
                        return activity.type === 'running' && activityDate >= weekStartRunning;
                    })
                    .reduce((total, activity) => total + (activity.distance || 0), 0);
                    
            case 'weight_target':
                const weightActivity = this.activities.find(activity => activity.type === 'weight');
                return weightActivity ? weightActivity.weight : 0;
                
            case 'sleep_hours':
                const recentSleep = this.activities
                    .filter(activity => activity.type === 'sleep')
                    .slice(0, 7);
                return recentSleep.length > 0 
                    ? recentSleep.reduce((total, activity) => total + activity.duration, 0) / recentSleep.length / 60
                    : 0;
                    
            default:
                return 0;
        }
    }

    getGoalStatus(goal, progress) {
        const deadline = new Date(goal.deadline);
        const now = new Date();
        
        if (progress >= 100) return 'completed';
        if (now > deadline) return 'overdue';
        return 'active';
    }

    getDaysUntilDeadline(deadline) {
        const deadlineDate = new Date(deadline);
        const now = new Date();
        const diffTime = deadlineDate - now;
        return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }

    getGoalTypeLabel(type) {
        const labels = {
            workout_frequency: 'Weekly Workouts',
            running_distance: 'Weekly Running Distance',
            weight_target: 'Weight Target',
            sleep_hours: 'Daily Sleep Hours'
        };
        return labels[type] || type;
    }

    exportData(format) {
        const includeActivities = document.getElementById('includeActivities').checked;
        const includeGoals = document.getElementById('includeGoals').checked;
        
        const data = {};
        if (includeActivities) data.activities = this.activities;
        if (includeGoals) data.goals = this.goals;
        
        const timestamp = new Date().toISOString().split('T')[0];
        
        if (format === 'json') {
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            this.downloadFile(blob, `fitness-data-${timestamp}.json`);
        } else if (format === 'csv') {
            const csv = this.convertToCSV(data);
            const blob = new Blob([csv], { type: 'text/csv' });
            this.downloadFile(blob, `fitness-data-${timestamp}.csv`);
        }
        
        this.showNotification(`Data exported as ${format.toUpperCase()}!`);
    }

    convertToCSV(data) {
        let csv = '';
        
        if (data.activities && data.activities.length > 0) {
            csv += 'Activities\n';
            csv += 'Date,Type,Duration (min),Intensity,Distance (mi),Weight (lbs),Notes\n';
            
            data.activities.forEach(activity => {
                const date = new Date(activity.date).toLocaleDateString();
                const distance = activity.distance || '';
                const weight = activity.weight || '';
                const notes = (activity.notes || '').replace(/"/g, '""');
                
                csv += `"${date}","${activity.type}","${activity.duration}","${activity.intensity}","${distance}","${weight}","${notes}"\n`;
            });
            
            csv += '\n';
        }
        
        if (data.goals && data.goals.length > 0) {
            csv += 'Goals\n';
            csv += 'Created,Type,Target,Deadline,Status,Notes\n';
            
            data.goals.forEach(goal => {
                const created = new Date(goal.createdAt).toLocaleDateString();
                const deadline = new Date(goal.deadline).toLocaleDateString();
                const notes = (goal.notes || '').replace(/"/g, '""');
                
                csv += `"${created}","${this.getGoalTypeLabel(goal.type)}","${goal.target}","${deadline}","${goal.status}","${notes}"\n`;
            });
        }
        
        return csv;
    }

    downloadFile(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    handleFileSelect(event) {
        const file = event.target.files[0];
        if (file) {
            document.getElementById('fileName').textContent = file.name;
            document.getElementById('importBtn').disabled = false;
        }
    }

    importData() {
        const file = document.getElementById('importFile').files[0];
        if (!file) return;
        
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = JSON.parse(e.target.result);
                
                if (data.activities && Array.isArray(data.activities)) {
                    this.activities = [...this.activities, ...data.activities];
                    this.saveToStorage();
                }
                
                if (data.goals && Array.isArray(data.goals)) {
                    this.goals = [...this.goals, ...data.goals];
                    this.saveGoalsToStorage();
                }
                
                this.updateStats();
                this.renderRecentActivities();
                this.renderGoals();
                this.updateChart();
                this.updateDataStats();
                
                this.showNotification('Data imported successfully!');
                this.closeDataModal();
                
            } catch (error) {
                this.showNotification('Error importing data. Please check the file format.');
            }
        };
        
        reader.readAsText(file);
    }

    updateDataStats() {
        document.getElementById('totalActivities').textContent = this.activities.length;
        document.getElementById('totalGoals').textContent = this.goals.length;
        
        const dataSize = (JSON.stringify({activities: this.activities, goals: this.goals}).length / 1024).toFixed(1);
        document.getElementById('dataSize').textContent = `${dataSize} KB`;
        
        const firstActivity = this.activities.length > 0 
            ? new Date(this.activities[this.activities.length - 1].date).toLocaleDateString()
            : '-';
        document.getElementById('firstActivity').textContent = firstActivity;
    }

    clearAllData() {
        if (confirm('Are you sure you want to clear all data? This action cannot be undone.')) {
            this.activities = [];
            this.goals = [];
            
            localStorage.removeItem('fitnessActivities');
            localStorage.removeItem('fitnessGoals');
            
            this.updateStats();
            this.renderRecentActivities();
            this.renderGoals();
            this.updateChart();
            this.updateDataStats();
            
            this.showNotification('All data cleared successfully!');
        }
    }


    switchChart(chartType) {
        document.querySelectorAll('.chart-tab').forEach(tab => tab.classList.remove('active'));
        document.querySelectorAll('.chart-panel').forEach(panel => panel.classList.remove('active'));
        
        document.querySelector(`[data-chart="${chartType}"]`).classList.add('active');
        document.getElementById(`${chartType}Chart`).classList.add('active');
    }

    switchRunningPeriod(period) {
        this.runningPeriod = period;
        document.querySelectorAll('.sub-tab').forEach(tab => tab.classList.remove('active'));
        document.querySelector(`[data-period="${period}"]`).classList.add('active');
        this.updateRunningChart();
    }

    getLast30Days() {
        const dates = [];
        for (let i = 29; i >= 0; i--) {
            const date = new Date();
            date.setDate(date.getDate() - i);
            dates.push(date.toLocaleDateString());
        }
        return dates;
    }

    getWeeklyRunning() {
        const days = [];
        const distances = [];
        
        // For testing: Show week of Aug 4-10, 2025 (Aug 5 run should appear)
        const testWeekStart = new Date(2025, 7, 4); // Aug 4, 2025 (month is 0-indexed)
        
        for (let i = 0; i < 7; i++) {
            const day = new Date(testWeekStart);
            day.setDate(testWeekStart.getDate() + i);
            
            // Label format: "MM/DD" 
            days.push(`${day.getMonth() + 1}/${day.getDate()}`);
            
            // Get running activities for this specific day
            const dayRunning = this.activities
                .filter(activity => {
                    if (activity.type !== 'running') return false;
                    const activityDate = new Date(activity.date);
                    const sameDay = activityDate.toDateString() === day.toDateString();
                    console.log(`Checking ${activity.date} vs ${day.toDateString()}: ${sameDay}`);
                    return sameDay;
                })
                .reduce((sum, activity) => {
                    const distanceMiles = parseFloat(activity.distance) || 0;
                    const distanceKm = distanceMiles * 1.60934; // Convert miles to km
                    return sum + distanceKm;
                }, 0);
            
            console.log(`${day.toDateString()}: ${dayRunning.toFixed(2)} km`);
            distances.push(dayRunning);
        }
        
        console.log('Aug 4-10 week running data:', { days, distances });
        console.log('All running activities:', this.activities.filter(a => a.type === 'running'));
        console.log('Test week start date:', testWeekStart.toDateString());
        console.log('Chart looking for dates:', days.map((day, i) => {
            const date = new Date(testWeekStart);
            date.setDate(testWeekStart.getDate() + i);
            return date.toDateString();
        }));
        return { labels: days, distances };
    }

    getMonthlyRunning() {
        const periods = [];
        const distances = [];
        const now = new Date();
        
        // Show past 30 days in 5-day periods (6 periods total)
        for (let i = 5; i >= 0; i--) {
            const periodEnd = new Date(now);
            periodEnd.setDate(now.getDate() - (i * 5));
            const periodStart = new Date(periodEnd);
            periodStart.setDate(periodEnd.getDate() - 4);
            
            // Label format: "MM/DD - MM/DD"
            const startLabel = `${periodStart.getMonth() + 1}/${periodStart.getDate()}`;
            const endLabel = `${periodEnd.getMonth() + 1}/${periodEnd.getDate()}`;
            periods.push(`${startLabel}-${endLabel}`);
            
            // Get running activities for this 5-day period
            const periodRunning = this.activities
                .filter(activity => {
                    if (activity.type !== 'running') return false;
                    const activityDate = new Date(activity.date);
                    return activityDate >= periodStart && activityDate <= periodEnd;
                })
                .reduce((sum, activity) => {
                    const distanceMiles = parseFloat(activity.distance) || 0;
                    const distanceKm = distanceMiles * 1.60934; // Convert miles to km
                    return sum + distanceKm;
                }, 0);
            
            distances.push(periodRunning);
        }
        
        console.log('Past 30 days running data (5-day periods):', { periods, distances });
        console.log('All running activities:', this.activities.filter(a => a.type === 'running'));
        return { labels: periods, distances };
    }

    getLast7Days() {
        const dates = [];
        for (let i = 6; i >= 0; i--) {
            const date = new Date();
            date.setDate(date.getDate() - i);
            dates.push(date.getMonth() + 1 + '/' + date.getDate());
        }
        return dates;
    }

    generateBedtimeData() {
        const data = [];
        for (let i = 6; i >= 0; i--) {
            const date = new Date();
            date.setDate(date.getDate() - i);
            const bedtime = 22.5 + (Math.random() - 0.5) * 1.5; // 22:30 ± 45 min
            data.push({
                x: date.getMonth() + 1 + '/' + date.getDate(),
                y: bedtime
            });
        }
        return data;
    }

    generateExerciseData() {
        const baseWeight = 180 + Math.random() * 60;
        return Array.from({length: 7}, () => baseWeight + (Math.random() - 0.5) * 40);
    }

    generateWeightData() {
        // Get actual weight data from activities
        const weightActivities = this.activities
            .filter(a => a.type === 'weight' && a.weight)
            .sort((a, b) => new Date(a.date) - new Date(b.date));
        
        console.log('Weight activities found:', weightActivities.length);
        console.log('Weight data:', weightActivities.map(w => ({ date: w.date, weight: w.weight })));
        
        if (weightActivities.length > 0) {
            // Use real weight data - create sparse array for last 30 days
            const dates = this.getLast30Days();
            const weightData = [];
            let lastKnownWeight = null;
            
            dates.forEach(dateStr => {
                // Find weight entry for this date
                const dayWeight = weightActivities.find(w => {
                    const weightDate = new Date(w.date).toLocaleDateString();
                    const targetDate = new Date(dateStr).toLocaleDateString();
                    return weightDate === targetDate;
                });
                
                if (dayWeight) {
                    lastKnownWeight = dayWeight.weight;
                    weightData.push(dayWeight.weight);
                } else {
                    // For days without weight entries, show gap (null) or last known
                    // Use null to create gaps in the line chart
                    weightData.push(lastKnownWeight);
                }
            });
            
            console.log('Generated weight data array:', weightData);
            return weightData;
        } else {
            // Return empty array instead of mock data when no real data exists
            console.log('No weight activities found, returning empty data');
            return Array.from({length: 30}, () => null);
        }
    }

    renderRecentActivitiesGrid() {
        const container = document.getElementById('recentActivities');
        const recentActivities = [
            { name: 'Running Session', stats: '7.7 km • 8:03/km', time: '2h ago', color: '#3b82f6' },
            { name: 'Strength Training', stats: '135 × 5, 130 × 5', time: '1d ago', color: '#f59e0b' },
            { name: 'Weight Measurement', stats: '78.4 kg', time: '2d ago', color: '#6b7280' },
            { name: 'Sleep Tracking', stats: '6h 30m', time: '2d ago', color: '#8b5cf6' }
        ];

        container.innerHTML = recentActivities.map(activity => `
            <div class="activity-item">
                <div class="activity-indicator" style="background-color: ${activity.color};"></div>
                <div class="activity-details">
                    <div class="activity-name">${activity.name}</div>
                    <div class="activity-stats">${activity.stats}</div>
                </div>
                <div class="activity-time">${activity.time}</div>
            </div>
        `).join('');
    }

    // API Integration Methods
    async checkAPIStatus() {
        try {
            const response = await fetch('/api/status');
            if (response.ok) {
                this.apiStatus = await response.json();
                this.updateAPIStatusUI();
            }
        } catch (error) {
            console.error('Error checking API status:', error);
        }
    }

    updateAPIStatusUI() {
        // Show/hide integration buttons based on API status
        const stravaBtn = document.getElementById('connectStrava');
        const vesyncBtn = document.getElementById('connectVeSync');
        const insightsBtn = document.getElementById('generateInsights');

        // Show Strava button if configured but not authenticated
        if (this.apiStatus.strava.configured && !this.apiStatus.strava.authenticated) {
            stravaBtn.style.display = 'block';
        } else {
            stravaBtn.style.display = 'none';
        }

        // Show VeSync button if configured but not authenticated
        if (this.apiStatus.vesync.configured && !this.apiStatus.vesync.authenticated) {
            vesyncBtn.style.display = 'block';
        } else {
            vesyncBtn.style.display = 'none';
        }

        // Show AI insights button if OpenAI is configured
        if (this.apiStatus.openai.configured) {
            insightsBtn.style.display = 'block';
        } else {
            insightsBtn.style.display = 'none';
        }
    }

    connectStrava() {
        window.location.href = '/auth/strava';
    }

    async connectVeSync() {
        try {
            const response = await fetch('/api/vesync/login');
            if (response.ok) {
                const data = await response.json();
                this.processVeSyncData(data);
                this.showNotification('VeSync connected successfully!');
                this.apiStatus.vesync.authenticated = true;
                this.updateAPIStatusUI();
            } else {
                const error = await response.json();
                this.showNotification(`VeSync connection failed: ${error.error}`);
            }
        } catch (error) {
            console.error('Error connecting to VeSync:', error);
            this.showNotification('VeSync connection failed');
        }
    }

    async loadStravaData() {
        if (!this.apiStatus.strava.authenticated) return;

        try {
            const [activitiesResponse, statsResponse] = await Promise.all([
                fetch('/api/strava/activities'),
                fetch('/api/strava/stats')
            ]);

            if (activitiesResponse.ok) {
                const activities = await activitiesResponse.json();
                this.processStravaActivities(activities);
            }

            if (statsResponse.ok) {
                const stats = await statsResponse.json();
                this.processStravaStats(stats);
            }
        } catch (error) {
            console.error('Error loading Strava data:', error);
        }
    }

    async loadVeSyncData() {
        if (!this.apiStatus.vesync.authenticated) return;

        try {
            const response = await fetch('/api/vesync/login');
            if (response.ok) {
                const data = await response.json();
                this.processVeSyncData(data);
                
                // Schedule automatic sync every 30 minutes
                setTimeout(() => {
                    this.loadVeSyncData();
                }, 30 * 60 * 1000);
            }
        } catch (error) {
            console.error('Error loading VeSync data:', error);
        }
    }

    processStravaActivities(stravaActivities) {
        // Convert Strava activities to our format and merge with existing data
        const convertedActivities = stravaActivities.map(activity => ({
            id: `strava_${activity.id}`,
            type: this.mapStravaActivityType(activity.type),
            duration: Math.round(activity.moving_time / 60), // Convert to minutes
            intensity: this.calculateIntensityFromStrava(activity),
            distance: activity.distance ? (activity.distance * 0.000621371).toFixed(2) : null, // Convert meters to miles
            notes: `Strava: ${activity.name}`,
            date: activity.start_date_local,
            timestamp: new Date(activity.start_date_local).getTime(),
            source: 'strava'
        }));

        // Merge with existing activities, avoiding duplicates
        const existingIds = new Set(this.activities.map(a => a.id));
        const newActivities = convertedActivities.filter(a => !existingIds.has(a.id));
        
        this.activities = [...newActivities, ...this.activities];
        this.saveToStorage();
        this.updateStats();
        this.renderRecentActivities();
        this.updateChart();

        if (newActivities.length > 0) {
            // Check if any of the new activities are running activities
            const newRunningActivities = newActivities.filter(a => a.type === 'running');
            if (newRunningActivities.length > 0) {
                this.updateRunningChart(); // Force running chart update
            }
            this.showNotification(`${newActivities.length} new activities imported from Strava!`);
        }
    }

    processStravaStats(stats) {
        // Update dashboard with Strava stats
        console.log('Strava stats:', stats);
        // You can use this data to enhance your dashboard metrics
    }

    processVeSyncData(data) {
        if (data.scales && data.scales.length > 0) {
            const latestScale = data.scales[0];
            
            // Store scale connection info
            this.vesyncScale = latestScale;
            
            if (latestScale.weight) {
                // Create a weight entry from VeSync data
                const weightActivity = {
                    id: `vesync_${Date.now()}`,
                    type: 'weight',
                    duration: 1,
                    intensity: 1,
                    weight: latestScale.weight,
                    notes: `VeSync: ${latestScale.device_name}`,
                    date: new Date().toISOString(),
                    timestamp: Date.now(),
                    source: 'vesync'
                };

                // Check if we already have a recent weight entry to avoid duplicates
                const recentWeight = this.activities.find(a => 
                    a.type === 'weight' && 
                    a.source === 'vesync' &&
                    (Date.now() - a.timestamp) < 24 * 60 * 60 * 1000 // Within 24 hours
                );

                if (!recentWeight) {
                    this.activities.unshift(weightActivity);
                    this.saveToStorage();
                    this.updateStats();
                    this.renderRecentActivities();
                    this.updateChart(); // Update weight chart
                    this.showNotification(`Weight updated from VeSync: ${latestScale.weight} lbs`);
                }
            } else {
                // Scale found but offline/no data - still update chart with existing data
                this.updateChart();
                this.showNotification(`VeSync scale "${latestScale.device_name}" found but ${latestScale.note || 'no recent data'}`);
            }
        }
    }

    async generateAIInsights() {
        if (!this.apiStatus.openai.configured) {
            this.showNotification('OpenAI API not configured');
            return;
        }

        try {
            const userData = {
                activities: this.activities.slice(0, 20), // Last 20 activities
                goals: this.goals,
                weight_data: this.getWeightTrend()
            };

            const response = await fetch('/api/chatgpt/insights', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ data: userData })
            });

            if (response.ok) {
                const data = await response.json();
                this.displayAIInsights(data.insight);
            } else {
                const error = await response.json();
                this.showNotification(`AI insights failed: ${error.error}`);
            }
        } catch (error) {
            console.error('Error generating AI insights:', error);
            this.showNotification('Failed to generate AI insights');
        }
    }

    displayAIInsights(insight) {
        const insightsContainer = document.getElementById('chatInsights');
        insightsContainer.innerHTML = `
            <div class="insight-content">
                <div class="insight-dot"></div>
                <p>${insight}</p>
            </div>
        `;
    }

    mapStravaActivityType(stravaType) {
        const typeMapping = {
            'Run': 'running',
            'Ride': 'exercise',
            'WeightTraining': 'exercise',
            'Workout': 'exercise',
            'Walk': 'running'
        };
        return typeMapping[stravaType] || 'exercise';
    }

    calculateIntensityFromStrava(activity) {
        // Calculate intensity based on effort level or heart rate if available
        if (activity.average_heartrate) {
            // Rough intensity calculation based on heart rate
            return Math.min(Math.max(Math.round((activity.average_heartrate - 60) / 20), 1), 10);
        }
        return 5; // Default moderate intensity
    }

    getWeightTrend() {
        const weightActivities = this.activities
            .filter(a => a.type === 'weight' && a.weight)
            .slice(0, 10)
            .map(a => ({ date: a.date, weight: a.weight }));
        
        return weightActivities;
    }

    debugRunningChart() {
        console.log('=== RUNNING CHART DEBUG ===');
        console.log('Total activities:', this.activities.length);
        console.log('Activities by type:', this.activities.reduce((acc, a) => {
            acc[a.type] = (acc[a.type] || 0) + 1;
            return acc;
        }, {}));
        
        const runningActivities = this.activities.filter(a => a.type === 'running');
        console.log('Running activities:', runningActivities);
        
        if (runningActivities.length > 0) {
            runningActivities.forEach((activity, i) => {
                console.log(`Run ${i + 1}:`, {
                    date: activity.date,
                    dateString: new Date(activity.date).toDateString(),
                    distance: activity.distance,
                    distanceKm: (parseFloat(activity.distance) || 0) * 1.60934
                });
            });
        }
        
        console.log('Chart period:', this.runningPeriod);
        const data = this.getWeeklyRunning();
        console.log('Chart data:', data);
        console.log('=== END DEBUG ===');
    }
}

// Initialize the app
document.addEventListener('DOMContentLoaded', () => {
    new FitnessDashboard();
});

// Register service worker for PWA
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js')
            .then((registration) => {
                console.log('SW registered: ', registration);
            })
            .catch((registrationError) => {
                console.log('SW registration failed: ', registrationError);
            });
    });
}