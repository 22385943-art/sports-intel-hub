// src/Projection Engine/ingestors/BaseIngestor.ts

export class BaseIngestor {
    /**
     * Motor de red centralizado Anti-CORS y Anti-Bloqueos.
     * Utiliza tu proxy local y tiene fallbacks a servicios externos públicos.
     */
    protected async fetchNBA(endpoint: string, retries = 2): Promise<any> {
        const fullUrl = `https://stats.nba.com/stats${endpoint}`;
        
        // Prioridad 1: Tu proxy local (Vite/Webpack). Prioridad 2: Proxys externos.
        const proxies = [
            `/nba-api${endpoint}`, 
            `https://api.allorigins.win/get?url=${encodeURIComponent(fullUrl)}`,
            `https://corsproxy.io/?${encodeURIComponent(fullUrl)}`
        ];
        
        for (let i = 0; i <= retries; i++) {
            for (const proxy of proxies) {
                try {
                    const res = await fetch(proxy, { headers: { 'Accept': 'application/json, text/plain, */*' } });
                    if (res.ok) {
                        const data = await res.json();
                        // Desempaquetado seguro para AllOrigins
                        if (data.contents) {
                            const parsed = JSON.parse(data.contents);
                            if (parsed.resultSets) return parsed;
                        }
                        if (data.resultSets) return data;
                    }
                } catch (e) {
                    // Fallo silencioso, intentamos el siguiente proxy
                }
            }
            await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
        }
        return null; 
    }

    /**
     * Helpers Universales de lectura de Arrays (NBA Stats Format)
     */
    protected getStat(row: any[], headers: string[], key: string): number {
        const idx = headers.indexOf(key);
        return idx !== -1 && row[idx] !== null ? Number(row[idx]) : 0;
    }

    protected getString(row: any[], headers: string[], key: string): string {
        const idx = headers.indexOf(key);
        return idx !== -1 && row[idx] !== null ? String(row[idx]) : "";
    }
}