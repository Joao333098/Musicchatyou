
// Authentication and User Management System
class AuthManager {
    constructor() {
        this.currentUser = null;
        this.users = JSON.parse(localStorage.getItem('ymp_users')) || {};
        this.loadCurrentUser();
    }

    loadCurrentUser() {
        const userId = localStorage.getItem('ymp_current_user');
        if (userId && this.users[userId]) {
            this.currentUser = this.users[userId];
        }
    }

    register(nickname, password) {
        if (this.users[nickname]) {
            throw new Error('Nickname já está em uso');
        }

        if (nickname.length < 3) {
            throw new Error('Nickname deve ter no mínimo 3 caracteres');
        }

        if (password.length < 6) {
            throw new Error('Senha deve ter no mínimo 6 caracteres');
        }

        const user = {
            id: nickname,
            nickname: nickname,
            name: nickname,
            password: this.hashPassword(password),
            playlists: [],
            listeningHistory: [],
            preferences: {
                favoriteGenres: [],
                skipThreshold: 30,
                likeThreshold: 60
            },
            createdAt: new Date().toISOString()
        };

        this.users[nickname] = user;
        this.saveUsers();
        return user;
    }

    login(nickname, password) {
        const user = this.users[nickname];
        if (!user) {
            throw new Error('Usuário não encontrado');
        }

        if (user.password !== this.hashPassword(password)) {
            throw new Error('Senha incorreta');
        }

        this.currentUser = user;
        localStorage.setItem('ymp_current_user', nickname);
        return user;
    }

    logout() {
        this.currentUser = null;
        localStorage.removeItem('ymp_current_user');
    }

    hashPassword(password) {
        // Simple hash for demo - in production use proper encryption
        return btoa(password);
    }

    saveUsers() {
        localStorage.setItem('ymp_users', JSON.stringify(this.users));
    }

    updateUser(updates) {
        if (!this.currentUser) return;
        Object.assign(this.currentUser, updates);
        this.users[this.currentUser.id] = this.currentUser;
        this.saveUsers();
    }

    isLoggedIn() {
        return this.currentUser !== null;
    }

    getCurrentUser() {
        return this.currentUser;
    }
}

const authManager = new AuthManager();
