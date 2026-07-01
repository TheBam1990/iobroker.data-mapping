"use strict";

const utils = require("@iobroker/adapter-core");

class DataMappingAdapter extends utils.Adapter {
    constructor(options = {}) {
        super({
            ...options,
            name: "data-mapping",
        });

        this.mappings = [];
        this.forwardBySource = new Map();
        this.reverseByTarget = new Map();
        this.internalWrites = new Map();
        this.cleanupTimer = null;

        this.on("ready", () => this.onReady());
        this.on("stateChange", (id, state) => this.onStateChange(id, state));
        this.on("unload", callback => this.onUnload(callback));
    }

    get cfg() {
        return {
            enabled: this.config.enabled !== false,
            mappings: this.parseMappings(this.config.mappings),
            writeAck: this.config.writeAck !== false,
            syncOnStart: this.config.syncOnStart === true || this.config.syncOnStart === "true",
            loopGuardMs: Math.max(Number(this.config.loopGuardMs || 1500), 100),
        };
    }

    async onReady() {
        await this.initObjects();
        await this.setStateAsync("info.connection", this.cfg.enabled, true);

        if (!this.cfg.enabled) {
            this.log.info("Adapter is disabled in configuration");
            return;
        }

        this.buildMappings();
        await this.subscribeConfiguredStates();
        await this.setStateAsync("info.activeMappings", this.mappings.length, true);
        await this.setStateAsync("info.lastError", "", true);

        this.cleanupTimer = this.setInterval(() => this.cleanupInternalWrites(), 30000);

        if (this.cfg.syncOnStart) {
            await this.syncAllForward();
        }
    }

    onUnload(callback) {
        try {
            if (this.cleanupTimer) {
                this.clearInterval(this.cleanupTimer);
                this.cleanupTimer = null;
            }
            callback();
        } catch {
            callback();
        }
    }

    async initObjects() {
        await this.setObjectNotExistsAsync("info", {
            type: "channel",
            common: { name: "Information" },
            native: {},
        });
        await this.ensureState("info.connection", "Adapter active", "boolean", "indicator.connected", true, false);
        await this.ensureState("info.activeMappings", "Active mappings", "number", "value", true, false);
        await this.ensureState("info.lastMapping", "Last executed mapping", "string", "text", true, false);
        await this.ensureState("info.lastError", "Last error", "string", "text", true, false);
    }

    parseMappings(value) {
        if (!value) return [];
        if (Array.isArray(value)) return value;
        try {
            const parsed = JSON.parse(String(value));
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    buildMappings() {
        this.mappings = [];
        this.forwardBySource.clear();
        this.reverseByTarget.clear();

        for (const [index, row] of this.cfg.mappings.entries()) {
            if (!row || row.enabled === false || row.enabled === "false") continue;
            const source = this.normalizeStateId(row.source || row.sourceId || row.from);
            const targets = this.parseTargets(row);
            if (!source || targets.length === 0) {
                this.log.warn(`Skipping mapping row ${index + 1}: missing source or target`);
                continue;
            }

            const mapping = {
                index: index + 1,
                name: String(row.name || `Mapping ${index + 1}`),
                source,
                targets: targets.filter(target => target && target !== source),
                bidirectional: row.bidirectional === true || row.bidirectional === "true",
            };
            if (mapping.targets.length === 0) continue;
            if (mapping.targets.length > 1 && mapping.bidirectional) {
                this.log.warn(`Mapping row ${mapping.index} "${mapping.name}": reverse direction disabled because more than one target is configured`);
                mapping.bidirectional = false;
            }

            this.mappings.push(mapping);
            if (!this.forwardBySource.has(mapping.source)) this.forwardBySource.set(mapping.source, []);
            this.forwardBySource.get(mapping.source).push(mapping);

            if (mapping.bidirectional) {
                for (const target of mapping.targets) {
                    if (!this.reverseByTarget.has(target)) this.reverseByTarget.set(target, []);
                    this.reverseByTarget.get(target).push(mapping);
                }
            }
        }
    }

    parseTargets(row) {
        const values = [];
        for (const key of ["target", "targetId", "to", "target1", "target2", "target3", "target4", "target5"]) {
            if (row[key] !== undefined && row[key] !== null && String(row[key]).trim()) {
                values.push(row[key]);
            }
        }
        if (row.targets !== undefined && row.targets !== null && String(row.targets).trim()) {
            values.push(row.targets);
        }

        const result = [];
        for (const value of values) {
            result.push(...this.parseTargetValue(value));
        }
        return [...new Set(result)];
    }

    parseTargetValue(value) {
        if (Array.isArray(value)) {
            return value.map(item => this.normalizeStateId(item)).filter(Boolean);
        }
        const text = String(value || "").trim();
        if (!text) return [];
        try {
            const parsed = JSON.parse(text);
            if (Array.isArray(parsed)) {
                return parsed.map(item => this.normalizeStateId(item)).filter(Boolean);
            }
        } catch {
            // fallback below
        }
        return text
            .split(/\r?\n|,/)
            .map(item => this.normalizeStateId(item))
            .filter(Boolean);
    }

    normalizeStateId(value) {
        return String(value || "").trim().replace(/^state\./, "");
    }

    async subscribeConfiguredStates() {
        const ids = new Set();
        for (const mapping of this.mappings) {
            ids.add(mapping.source);
            if (mapping.bidirectional) {
                mapping.targets.forEach(target => ids.add(target));
            }
        }

        for (const id of ids) {
            await this.subscribeForeignStatesAsync(id);
            this.log.debug(`Subscribed ${id}`);
        }
        this.log.info(`Data-Mapping active mappings: ${this.mappings.length}, subscribed states: ${ids.size}`);
    }

    async onStateChange(id, state) {
        if (!state || !this.cfg.enabled) return;

        if (this.isInternalEcho(id, state.val)) {
            this.log.debug(`Ignored internal echo for ${id}`);
            return;
        }

        const forwardMappings = this.forwardBySource.get(id) || [];
        for (const mapping of forwardMappings) {
            await this.applyForward(mapping, state);
        }

        const reverseMappings = this.reverseByTarget.get(id) || [];
        for (const mapping of reverseMappings) {
            await this.applyReverse(mapping, id, state);
        }
    }

    async applyForward(mapping, state) {
        for (const target of mapping.targets) {
            await this.writeMappedState(target, state.val, state, `${mapping.name}: ${mapping.source} -> ${target}`);
        }
    }

    async applyReverse(mapping, changedTarget, state) {
        await this.writeMappedState(mapping.source, state.val, state, `${mapping.name}: ${changedTarget} -> ${mapping.source}`);
    }

    async writeMappedState(id, value, sourceState, description) {
        try {
            this.markInternalWrite(id, value);
            await this.setForeignStateAsync(id, {
                val: value,
                ack: this.cfg.writeAck,
                q: sourceState.q || 0,
            });
            await this.setStateAsync("info.lastMapping", `${new Date().toISOString()} ${description}`, true);
            await this.setStateAsync("info.lastError", "", true);
            this.log.debug(description);
        } catch (error) {
            await this.setStateAsync("info.lastError", `${description}: ${error.message}`, true);
            this.log.warn(`Mapping failed ${description}: ${error.message}`);
        }
    }

    markInternalWrite(id, value) {
        this.internalWrites.set(id, {
            value: this.stableValue(value),
            until: Date.now() + this.cfg.loopGuardMs,
        });
    }

    isInternalEcho(id, value) {
        const guard = this.internalWrites.get(id);
        if (!guard) return false;
        if (Date.now() > guard.until) {
            this.internalWrites.delete(id);
            return false;
        }
        if (guard.value === this.stableValue(value)) {
            this.internalWrites.delete(id);
            return true;
        }
        return false;
    }

    cleanupInternalWrites() {
        const now = Date.now();
        for (const [id, guard] of this.internalWrites.entries()) {
            if (now > guard.until) this.internalWrites.delete(id);
        }
    }

    stableValue(value) {
        if (value === undefined) return "undefined";
        if (typeof value === "object") {
            try {
                return JSON.stringify(value);
            } catch {
                return String(value);
            }
        }
        return `${typeof value}:${String(value)}`;
    }

    async syncAllForward() {
        for (const mapping of this.mappings) {
            try {
                const state = await this.getForeignStateAsync(mapping.source);
                if (state) {
                    await this.applyForward(mapping, state);
                }
            } catch (error) {
                this.log.warn(`Initial sync failed for ${mapping.source}: ${error.message}`);
            }
        }
    }

    async ensureState(id, name, type, role, read, write) {
        await this.setObjectNotExistsAsync(id, {
            type: "state",
            common: {
                name,
                type,
                role,
                read,
                write,
            },
            native: {},
        });
    }
}

if (require.main !== module) {
    module.exports = options => new DataMappingAdapter(options);
} else {
    new DataMappingAdapter();
}
