
// AI-Powered Music Recommendation System
class MusicRecommendationEngine {
    constructor() {
        this.GEMINI_API_KEY = null; // Will be set from secrets
        this.listeningData = [];
        this.loadListeningHistory();
    }

    setGeminiApiKey(key) {
        this.GEMINI_API_KEY = key;
    }

    trackListeningSession(song, duration, completed) {
        const session = {
            videoId: song.videoId,
            songName: song.songName,
            authorName: song.authorName,
            duration: duration,
            completed: completed,
            timestamp: new Date().toISOString(),
            userId: authManager.currentUser?.id
        };

        this.listeningData.push(session);
        this.saveListeningHistory();

        // Update user preferences based on listening patterns
        if (authManager.isLoggedIn() && completed && duration > 30) {
            this.updateUserPreferences(song, duration);
        }
    }

    saveListeningHistory() {
        const user = authManager.getCurrentUser();
        if (user) {
            user.listeningHistory = this.listeningData;
            authManager.updateUser(user);
        }
    }

    loadListeningHistory() {
        const user = authManager.getCurrentUser();
        if (user && user.listeningHistory) {
            this.listeningData = user.listeningHistory;
        }
    }

    updateUserPreferences(song, duration) {
        const user = authManager.getCurrentUser();
        if (!user) return;

        // Extract genre/style from song metadata
        const genre = this.extractGenre(song.authorName);
        if (genre && !user.preferences.favoriteGenres.includes(genre)) {
            user.preferences.favoriteGenres.push(genre);
        }

        authManager.updateUser(user);
    }

    extractGenre(authorName) {
        // Simple genre detection - can be enhanced
        const genreKeywords = {
            'J-Pop': ['Official髭男dism', 'SEKAI NO OWARI', 'Yamane Marina'],
            'Electronic': ['TheFatRat', 'Tungevaag', 'Raaban'],
            'Anime': ['打打だいず', 'Topic']
        };

        for (const [genre, keywords] of Object.entries(genreKeywords)) {
            if (keywords.some(keyword => authorName.includes(keyword))) {
                return genre;
            }
        }
        return 'Unknown';
    }

    async generateRecommendations() {
        if (!this.GEMINI_API_KEY) {
            console.error('Gemini API key not configured');
            return [];
        }

        const topSongs = this.getTopListenedSongs(5);
        const prompt = this.buildRecommendationPrompt(topSongs);

        try {
            const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${this.GEMINI_API_KEY}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    contents: [{
                        parts: [{
                            text: prompt
                        }]
                    }]
                })
            });

            const data = await response.json();
            const recommendations = this.parseGeminiResponse(data);
            return recommendations;
        } catch (error) {
            console.error('Error generating recommendations:', error);
            return [];
        }
    }

    getTopListenedSongs(limit = 5) {
        const songStats = {};
        
        this.listeningData.forEach(session => {
            if (!songStats[session.videoId]) {
                songStats[session.videoId] = {
                    videoId: session.videoId,
                    songName: session.songName,
                    authorName: session.authorName,
                    totalDuration: 0,
                    playCount: 0
                };
            }
            songStats[session.videoId].totalDuration += session.duration;
            songStats[session.videoId].playCount += 1;
        });

        const topSongs = Object.values(songStats)
            .sort((a, b) => b.totalDuration - a.totalDuration)
            .slice(0, limit);
        
        // Se não há histórico suficiente, usar músicas da playlist atual
        if (topSongs.length === 0 && typeof playlist !== 'undefined' && playlist.length > 0) {
            console.log('Usando playlist atual para recomendações');
            return playlist.slice(0, Math.min(limit, playlist.length));
        }
        
        return topSongs;
    }

    buildRecommendationPrompt(topSongs) {
        const songList = topSongs.map(s => `"${s.songName}" by ${s.authorName}`).join('\n');
        
        return `Você é um especialista em recomendação de músicas. Analise as músicas que o usuário mais ouve e recomende 5 músicas SIMILARES.

🎵 MÚSICAS FAVORITAS DO USUÁRIO:
${songList}

📋 INSTRUÇÕES:
1. Analise o ESTILO MUSICAL, GÊNERO e MOOD das músicas listadas
2. Recomende 5 músicas DIFERENTES mas com estilo SIMILAR
3. Use artistas CONHECIDOS no YouTube Music
4. NÃO repita músicas que já estão na lista
5. Retorne APENAS um JSON válido no formato:

[
  {"songName": "Nome da Música 1", "artistName": "Nome do Artista 1"},
  {"songName": "Nome da Música 2", "artistName": "Nome do Artista 2"},
  {"songName": "Nome da Música 3", "artistName": "Nome do Artista 3"},
  {"songName": "Nome da Música 4", "artistName": "Nome do Artista 4"},
  {"songName": "Nome da Música 5", "artistName": "Nome do Artista 5"}
]

⚠️ IMPORTANTE: 
- Retorne SOMENTE o JSON, sem texto adicional
- Use nomes EXATOS de músicas e artistas como aparecem no YouTube
- Foque em músicas do MESMO GÊNERO das favoritas
- Priorize artistas POPULARES e facilmente encontrados

Responda APENAS com o JSON:`;
    }

    parseGeminiResponse(data) {
        try {
            const text = data.candidates[0].content.parts[0].text;
            console.log('Resposta da IA:', text);
            
            // Tentar extrair JSON da resposta
            let jsonMatch = text.match(/\[[\s\S]*\]/);
            
            if (!jsonMatch) {
                // Tentar limpar a resposta removendo markdown
                const cleaned = text.replace(/```json\n?|\n?```/g, '').trim();
                jsonMatch = cleaned.match(/\[[\s\S]*\]/);
            }
            
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                console.log('Recomendações parseadas:', parsed);
                return parsed;
            }
            
            console.warn('Nenhum JSON encontrado na resposta');
        } catch (error) {
            console.error('Error parsing Gemini response:', error);
        }
        return [];
    }

    async searchAndAddRecommendations() {
        const recommendations = await this.generateRecommendations();
        
        for (const rec of recommendations) {
            // Search YouTube for the recommended song
            const searchQuery = `${rec.artistName} ${rec.songName}`;
            await this.searchAndAddToPlaylist(searchQuery);
        }
    }

    async searchAndAddToPlaylist(query) {
        try {
            console.log('Buscando recomendação:', query);
            const apiUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(query)}&type=video&videoCategoryId=10&maxResults=1&key=${YOUTUBE_API_KEY}`;
            const proxiedUrl = `https://corsproxy.io/?${encodeURIComponent(apiUrl)}`;
            
            const response = await fetch(proxiedUrl);
            
            if (!response.ok) {
                console.error('Erro na busca:', response.status);
                return false;
            }
            
            const data = await response.json();
            
            if (data.items && data.items.length > 0) {
                const item = data.items[0];
                const newSong = {
                    videoId: item.id.videoId,
                    songName: item.snippet.title,
                    authorName: item.snippet.channelTitle,
                    albumArt: item.snippet.thumbnails.high.url
                };
                
                console.log('Música encontrada:', newSong.songName);
                
                // Adicionar à playlist principal do usuário
                const user = authManager.getCurrentUser();
                if (user && user.playlists && user.playlists[0]) {
                    // Evitar duplicatas
                    if (!user.playlists[0].songs.some(s => s.videoId === newSong.videoId)) {
                        user.playlists[0].songs.push(newSong);
                        authManager.updateUser(user);
                        
                        // Atualizar playlist global
                        if (typeof playlist !== 'undefined') {
                            playlist.push(newSong);
                        }
                        return true;
                    } else {
                        console.log('Música já existe na playlist');
                        return false;
                    }
                }
            }
            return false;
        } catch (error) {
            console.error('Error searching for recommendation:', error);
            return false;
        }
    }
}

const recommendationEngine = new MusicRecommendationEngine();
