
// Integration between auth, AI, and existing player functionality

// Initialize authentication
document.addEventListener('DOMContentLoaded', function() {
    const authScreen = document.getElementById('authScreen');
    const mainApp = document.getElementById('mainApp');
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const authToggleLink = document.getElementById('authToggleLink');
    const authToggleText = document.getElementById('authToggleText');
    const logoutBtn = document.getElementById('logoutBtn');
    const userAvatar = document.getElementById('userAvatar');

    // Check if user is already logged in
    if (authManager.isLoggedIn()) {
        showMainApp();
    }

    // Login form submission
    loginForm.addEventListener('submit', function(e) {
        e.preventDefault();
        const nickname = document.getElementById('loginNickname').value.trim();
        const password = document.getElementById('loginPassword').value;

        try {
            authManager.login(nickname, password);
            showMainApp();
        } catch (error) {
            alert(error.message);
        }
    });

    // Register form submission
    registerForm.addEventListener('submit', function(e) {
        e.preventDefault();
        const nickname = document.getElementById('registerNickname').value.trim();
        const password = document.getElementById('registerPassword').value;
        const passwordConfirm = document.getElementById('registerPasswordConfirm').value;

        if (password !== passwordConfirm) {
            alert('As senhas não coincidem!');
            return;
        }

        try {
            authManager.register(nickname, password);
            authManager.login(nickname, password);
            showMainApp();
        } catch (error) {
            alert(error.message);
        }
    });

    // Toggle between login and register
    authToggleLink.addEventListener('click', function() {
        loginForm.classList.toggle('hidden');
        registerForm.classList.toggle('hidden');

        if (loginForm.classList.contains('hidden')) {
            authToggleText.textContent = 'Já tem uma conta?';
            authToggleLink.textContent = 'Entrar';
        } else {
            authToggleText.textContent = 'Não tem uma conta?';
            authToggleLink.textContent = 'Cadastre-se';
        }
    });

    // Logout
    logoutBtn.addEventListener('click', function() {
        authManager.logout();
        location.reload();
    });

    function showMainApp() {
        authScreen.style.display = 'none';
        mainApp.classList.add('authenticated');

        const user = authManager.getCurrentUser();
        userAvatar.textContent = user.name.charAt(0).toUpperCase();

        // Load user's playlist
        loadUserPlaylist();

        // Initialize recommendation engine
        initializeAI();
    }

    function loadUserPlaylist() {
        const user = authManager.getCurrentUser();
        // Inicializa playlist vazia se não existir
        if (!user.playlists || user.playlists.length === 0) {
            user.playlists = [{
                name: 'Minha Playlist',
                songs: []
            }];
            authManager.updateUser(user);
        }
        playlist = user.playlists[0].songs || [];

        // Carregar API do YouTube se não estiver carregada
        if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
            const tag = document.createElement('script');
            tag.src = 'https://www.youtube.com/iframe_api';
            const firstScriptTag = document.getElementsByTagName('script')[0];
            firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
        }

        // Configurar callback global
        window.onYouTubeIframeAPIReady = function() {
            console.log('YouTube API carregada!');
            initializePlayer();
        };

        // Se API já carregada, inicializar player
        if (window.YT && window.YT.Player) {
            initializePlayer();
        }

        renderPlaylist(playlist);
    }

    function initializePlayer() {
        if (playlist.length > 0 && !player) {
            const firstSong = playlist[0];
            selectedVideoId = firstSong.videoId;

            player = new YT.Player('player', {
                videoId: selectedVideoId,
                playerVars: {
                    autoplay: 0,
                    controls: 0,
                    modestbranding: 1,
                    showinfo: 0,
                    rel: 0
                },
                events: {
                    'onReady': (event) => {
                        event.target.setVolume(currentVolume || 100);
                        if (typeof updateVolumeUI === 'function') {
                            updateVolumeUI(currentVolume || 100);
                        }
                    },
                    'onStateChange': handlePlayerStateChange,
                    'onError': handleVideoError
                }
            });
        }
    }

    // Override savePlaylist to save to user's account
    const originalSavePlaylist = window.savePlaylist;
    window.savePlaylist = function() {
        const user = authManager.getCurrentUser();
        if (user) {
            if (!user.playlists || user.playlists.length === 0) {
                user.playlists = [{
                    name: 'Minha Playlist',
                    songs: []
                }];
            }
            user.playlists[0].songs = playlist;
            authManager.updateUser(user);
        }
        if (originalSavePlaylist) {
            originalSavePlaylist();
        }
    }

    // YouTube Search
    const youtubeSearchInput = document.getElementById('youtubeSearchInput');
    const searchResults = document.getElementById('searchResults');
    let searchTimeout;

    youtubeSearchInput.addEventListener('input', function() {
        clearTimeout(searchTimeout);
        const query = this.value.trim();

        if (query.length < 2) {
            searchResults.innerHTML = '<p style="text-align: center; color: var(--text-tertiary); margin-top: 24px;">Pesquise músicas para adicionar à sua playlist</p>';
            return;
        }

        searchTimeout = setTimeout(() => {
            performYouTubeSearch(query);
        }, 500);
    });

    async function performYouTubeSearch(query) {
        searchResults.innerHTML = '<p style="text-align: center; color: var(--text-tertiary); margin-top: 24px;"><i class="bx bx-loader-circle bx-spin"></i> Pesquisando...</p>';

        try {
            // Usa a API Key já configurada no config.js
            const apiKey = typeof YOUTUBE_API_KEY !== 'undefined' ? YOUTUBE_API_KEY : window.YOUTUBE_API_KEY;

            if (!apiKey || apiKey === 'YOUR_YOUTUBE_API_KEY') {
                searchResults.innerHTML = '<p style="text-align: center; color: var(--danger); margin-top: 24px;">Configure a API Key do YouTube no config.js</p>';
                return;
            }

            const apiUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(query)}&type=video&videoCategoryId=10&maxResults=10&key=${apiKey}`;
            const proxiedUrl = `https://corsproxy.io/?${encodeURIComponent(apiUrl)}`;

            console.log('Buscando no YouTube:', query);

            const response = await fetch(proxiedUrl);

            if (!response.ok) {
                const errorText = await response.text();
                console.error('Erro na resposta:', errorText);
                throw new Error(`HTTP ${response.status}`);
            }

            const data = await response.json();

            if (data.items && data.items.length > 0) {
                renderSearchResults(data.items);
            } else {
                searchResults.innerHTML = '<p style="text-align: center; color: var(--text-tertiary); margin-top: 24px;">Nenhum resultado encontrado</p>';
            }
        } catch (error) {
            console.error('Erro na busca:', error);
            searchResults.innerHTML = '<p style="text-align: center; color: var(--danger); margin-top: 24px;">Erro ao pesquisar no YouTube. Tente novamente.</p>';
        }
    }

    function renderSearchResults(items) {
        searchResults.innerHTML = items.map(item => `
            <div class="search-result-item">
                <img src="${item.snippet.thumbnails.default.url}" alt="Thumbnail" class="search-result-thumbnail">
                <div class="search-result-info">
                    <div class="search-result-title">${item.snippet.title}</div>
                    <div class="search-result-channel">${item.snippet.channelTitle}</div>
                </div>
                <button class="search-result-add-btn" data-video-id="${item.id.videoId}" data-title="${item.snippet.title}" data-channel="${item.snippet.channelTitle}" data-thumbnail="${item.snippet.thumbnails.high.url}">
                    <i class='bx bx-plus'></i>
                </button>
            </div>
        `).join('');

        // Add click handlers
        searchResults.querySelectorAll('.search-result-add-btn').forEach(btn => {
            btn.addEventListener('click', function() {
                const videoId = this.dataset.videoId;
                const title = this.dataset.title;
                const channel = this.dataset.channel;
                const thumbnail = this.dataset.thumbnail;

                addToPlaylist(videoId, title, channel, thumbnail);
            });
        });
    }

    function addToPlaylist(videoId, songName, authorName, albumArt) {
        // Check if song already exists
        if (playlist.some(song => song.videoId === videoId)) {
            showToast('Esta música já está na sua playlist!', 'warning');
            return;
        }

        const newSong = {
            videoId: videoId,
            songName: songName,
            authorName: authorName,
            albumArt: albumArt
        };

        playlist.push(newSong);
        window.savePlaylist();
        renderPlaylist(playlist);
        showToast(`${songName} adicionada à playlist!`, 'success');
    }

    // Toast Notification System
    function showToast(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `custom-toast toast-${type}`;
        toast.innerHTML = `
            <div class="toast-content">
                <i class="bx ${type === 'success' ? 'bx-check-circle' : type === 'warning' ? 'bx-error-circle' : type === 'error' ? 'bx-x-circle' : 'bx-info-circle'}"></i>
                <span>${message}</span>
            </div>
        `;
        document.body.appendChild(toast);

        setTimeout(() => toast.classList.add('show'), 10);
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }

    // Controles do Player
    const playPauseBtn = document.getElementById('playPauseBtn');
    const prevBtn = document.getElementById('prevBtn');
    const nextBtn = document.getElementById('nextBtn');
    const volumeSlider = document.getElementById('volumeSlider');
    const volumeFill = document.getElementById('volumeFill');
    const progressBar = document.getElementById('progressBar');
    const progressFill = document.getElementById('progressFill');

   if (playPauseBtn) {
    playPauseBtn.addEventListener('click', function() {
        // Corrige player não inicializado
        if ((!window.player || !window.player.getPlayerState) && playlist.length > 0) {
            console.warn('Player ainda não estava pronto. Inicializando agora...');
            initializePlayer();
            showToast('Player inicializado! Tente novamente.', 'info');
            return;
        }

        // Se ainda não há músicas
        if (!playlist || playlist.length === 0) {
            showToast('Adicione músicas à playlist primeiro!', 'warning');
            return;
        }

        const state = window.player?.getPlayerState?.();
        if (state === 1) { // Tocando
            window.player.pauseVideo();
            this.innerHTML = '<i class="bx bx-play"></i>';
        } else {
            window.player.playVideo();
            this.innerHTML = '<i class="bx bx-pause"></i>';
        }
    });
}

    if (prevBtn) {
        prevBtn.addEventListener('click', function() {
            const currentIndex = playlist.findIndex(s => s.videoId === selectedVideoId);
            if (currentIndex > 0) {
                const prevSong = playlist[currentIndex - 1];
                if (window.player) {
                    window.player.loadVideoById(prevSong.videoId);
                    window.player.playVideo();
                    selectedVideoId = prevSong.videoId;
                    updateNowPlaying(prevSong);
                }
            }
        });
    }

    if (nextBtn) {
        nextBtn.addEventListener('click', function() {
            const currentIndex = playlist.findIndex(s => s.videoId === selectedVideoId);
            if (currentIndex < playlist.length - 1) {
                const nextSong = playlist[currentIndex + 1];
                if (window.player) {
                    window.player.loadVideoById(nextSong.videoId);
                    window.player.playVideo();
                    selectedVideoId = nextSong.videoId;
                    updateNowPlaying(nextSong);
                }
            }
        });
    }

    if (volumeSlider) {
        volumeSlider.addEventListener('click', function(e) {
            const rect = this.getBoundingClientRect();
            const percent = (e.clientX - rect.left) / rect.width;
            const volume = Math.round(percent * 100);

            if (window.player && window.player.setVolume) {
                window.player.setVolume(volume);
                volumeFill.style.width = volume + '%';
            }
        });
    }

    function updateNowPlaying(song) {
        document.getElementById('songTitle').textContent = song.songName;
        document.getElementById('songArtist').textContent = song.authorName;
        document.getElementById('albumArt').src = song.albumArt;

        // Update active song in playlist
        document.querySelectorAll('.song-item').forEach(item => {
            item.classList.toggle('active', item.dataset.videoId === song.videoId);
        });
    }

    // AI Recommendations
    const generateBtn = document.getElementById('generateBtn');
    if (generateBtn) {
        generateBtn.addEventListener('click', async function() {
            if (playlist.length === 0) {
                showToast('Adicione músicas à sua playlist primeiro!', 'warning');
                return;
            }

            this.disabled = true;
            this.innerHTML = '<i class="bx bx-loader-circle bx-spin"></i> Gerando...';

            try {
                const recommendations = await recommendationEngine.generateRecommendations();
                if (recommendations.length === 0) {
                    showToast('Nenhuma recomendação encontrada. Adicione mais músicas à sua playlist!', 'info');
                    this.disabled = false;
                    this.innerHTML = '<i class="bx bx-sparkles"></i> Gerar Recomendações';
                    return;
                }

                // Adicionar recomendações à playlist principal
                let addedCount = 0;
                for (const rec of recommendations) {
                    const searchQuery = `${rec.artistName} ${rec.songName}`;
                    const added = await recommendationEngine.searchAndAddToPlaylist(searchQuery);
                    if (added) addedCount++;
                }

                // Atualizar UI
                loadUserPlaylist();
                showToast(`${addedCount} recomendações adicionadas à sua playlist!`, 'success');
                renderRecommendations();
            } catch (error) {
                console.error('Error generating recommendations:', error);
                showToast('Erro ao gerar recomendações. Verifique se a API Gemini está configurada.', 'error');
            } finally {
                this.disabled = false;
                this.innerHTML = '<i class="bx bx-sparkles"></i> Gerar Recomendações';
            }
        });
    }

    function renderRecommendations() {
        const container = document.getElementById('recommendationsContent');
        const topSongs = recommendationEngine.getTopListenedSongs(5);

        if (topSongs.length === 0) {
            container.innerHTML = '<p style="text-align: center; color: var(--text-tertiary); margin-top: 24px;">Ouça algumas músicas para receber recomendações personalizadas!</p>';
            return;
        }

        container.innerHTML = '<h4 style="font-size: 14px; color: var(--text-secondary); margin-bottom: 12px;">Baseado em:</h4>' + 
            topSongs.map((song, index) => `
            <div class="song-item" data-video-id="${song.videoId}">
                <span class="song-number">${index + 1}</span>
                <div class="song-info">
                    <div class="song-title">${song.songName}</div>
                    <div class="song-artist">${song.authorName}</div>
                </div>
            </div>
        `).join('');
    }

    function initializeAI() {
        // Set Gemini API key from config or secrets
        if (typeof GEMINI_API_KEY !== 'undefined') {
            recommendationEngine.setGeminiApiKey(GEMINI_API_KEY);
        }

        // Track listening sessions
        const originalLoadNewVideo = window.loadNewVideo;
        window.loadNewVideo = function(videoId, albumArtUrl, songObject) {
            const startTime = Date.now();

            originalLoadNewVideo(videoId, albumArtUrl, songObject);

            // Track when song ends or changes
            window.addEventListener('beforeunload', function() {
                const duration = (Date.now() - startTime) / 1000;
                recommendationEngine.trackListeningSession(songObject, duration, true);
            });
        };

        // Update background based on album art colors
        updateDynamicBackground();
    }

    function updateDynamicBackground() {
        const albumArt = document.getElementById('albumArt');

        albumArt.addEventListener('load', function() {
            // Simple heuristic for warm/cool colors
            const src = this.src;

            // You can enhance this with a color extraction library
            if (src.includes('hqdefault')) {
                document.body.classList.toggle('warm-palette', Math.random() > 0.5);
                document.body.classList.toggle('cool-palette', Math.random() > 0.5);
            }
        });
    }

    // Settings Menu
    const settingsBtn = document.getElementById('settingsBtn');
    const settingsMenu = document.getElementById('settingsMenu');
    const settingsCloseBtn = settingsMenu.querySelector('.settings-close-btn');

    settingsBtn.addEventListener('click', function() {
        settingsMenu.classList.toggle('active');
    });

    settingsCloseBtn.addEventListener('click', function() {
        settingsMenu.classList.remove('active');
    });

    // Close settings when clicking outside
    document.addEventListener('click', function(e) {
        if (!settingsBtn.contains(e.target) && !settingsMenu.contains(e.target)) {
            settingsMenu.classList.remove('active');
        }
    });
});

// Render playlist with new design
function renderPlaylist(songs) {
    const container = document.getElementById('playlistContent');

    if (songs.length === 0) {
        container.innerHTML = '<p style="text-align: center; color: var(--text-tertiary); margin-top: 24px;">Nenhuma música na playlist ainda.</p>';
        return;
    }

    container.innerHTML = songs.map((song, index) => `
        <div class="song-item ${index === 0 ? 'active' : ''}" data-video-id="${song.videoId}">
            <span class="song-number">${index + 1}</span>
            <div class="song-info">
                <div class="song-title">${song.songName}</div>
                <div class="song-artist">${song.authorName}</div>
            </div>
            <button class="remove-song-btn" data-video-id="${song.videoId}" title="Remover música">
                <i class='bx bx-x'></i>
            </button>
        </div>
    `).join('');

    // Add click handlers para tocar música
    container.querySelectorAll('.song-item').forEach(item => {
        item.addEventListener('click', function(e) {
            // Não tocar se clicou no botão de remover
            if (e.target.closest('.remove-song-btn')) return;

            const videoId = this.dataset.videoId;
            const song = songs.find(s => s.videoId === videoId);

            if (window.player && window.player.loadVideoById) {
                window.player.loadVideoById(videoId);
                window.player.playVideo();

                // Atualizar UI
                document.getElementById('songTitle').textContent = song.songName;
                document.getElementById('songArtist').textContent = song.authorName;
                document.getElementById('albumArt').src = song.albumArt;

                // Update active state
                container.querySelectorAll('.song-item').forEach(i => i.classList.remove('active'));
                this.classList.add('active');
            } else {
                showToast('Player não está pronto. Aguarde...', 'warning');
            }
        });
    });

    // Add click handlers para remover música
    container.querySelectorAll('.remove-song-btn').forEach(btn => {
        btn.addEventListener('click', function(e) {
            e.stopPropagation();
            const videoId = this.dataset.videoId;
            removeSongFromPlaylist(videoId);
        });
    });
}

function removeSongFromPlaylist(videoId) {
    const songIndex = playlist.findIndex(s => s.videoId === videoId);
    if (songIndex === -1) return;

    const songName = playlist[songIndex].songName;

    // Remover da playlist
    playlist.splice(songIndex, 1);

    // Salvar
    window.savePlaylist();

    // Re-renderizar
    renderPlaylist(playlist);

    showToast(`${songName} removida da playlist!`, 'success');
}

