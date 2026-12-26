import { ApplicationCommand, ApplicationCommandInputType, ApplicationCommandType, BunnyApplicationCommand } from "@lib/api/commands/types";
import { after, instead } from "@lib/api/patcher";
import { bootLog } from "@lib/utils/bootLog";
import { makeNonce } from "@lib/utils/nonce";
import { logger } from "@lib/utils/logger";
import { commands as commandsModule, messageUtil } from "@metro/common";

let commands: ApplicationCommand[] = [];

function describeError(e: any): string {
    if (e instanceof Error) {
        const cause = (e as any).cause;
        return `${e.stack ?? e.message}${cause ? `\nCaused by: ${cause instanceof Error ? cause.stack ?? cause.message : String(cause)}` : ""}`;
    }
    return String(e);
}

/**
 * Sends a command result to a channel. Newer Discord requires a nonce in the 4th
 * argument of sendMessage or the message is silently dropped.
 * @internal
 */
export function sendCommandResult(channelId: string, result: any) {
    (messageUtil as any).sendMessage(channelId, result, void 0, { nonce: makeNonce() });
}

/**
 * @internal
 */
let builtInLogs = 0;

export function patchCommands() {
    const unpatch = after("getBuiltInCommands", commandsModule, ([type], res: ApplicationCommand[]) => {
        const added = commands.filter(c =>
            (type instanceof Array ? type.includes(c.type) : type === c.type)
            && c.__bunny?.shouldHide?.() !== false);
        if (builtInLogs < 60) {
            builtInLogs++;
            try {
                bootLog(`Pikacord: getBuiltInCommands type=${JSON.stringify(type)} res=${res?.length} adding=${added.length} (${added.map(c => c.name + ":" + c.id).join(",")})`);
            } catch { }
        }
        return [...res, ...added];
    });

    // Register core commands
    [
        require("@core/commands/eval"),
        require("@core/commands/debug"),
        require("@core/commands/plugins")
    ].forEach(r => registerCommand(r.default()));

    return () => {
        commands = [];
        unpatch();
    };
}

export function registerCommand(command: BunnyApplicationCommand): () => void {
    // Get built in commands
    let builtInCommands: ApplicationCommand[];
    try {
        builtInCommands = commandsModule.getBuiltInCommands(ApplicationCommandType.CHAT, true, false);
    } catch {
        builtInCommands = commandsModule.getBuiltInCommands(Object.values(ApplicationCommandType), true, false);
    }

    builtInCommands.sort((a: ApplicationCommand, b: ApplicationCommand) => parseInt(b.id!) - parseInt(a.id!));

    const lastCommand = builtInCommands[builtInCommands.length - 1];

    // Override the new command's id to the last command id - 1
    const lastId = lastCommand?.id;
    const parsedLast = parseInt(lastId as any, 10);
    command.id = (Number.isFinite(parsedLast) ? parsedLast - 1 : -1).toString();
    try {
        bootLog(`Pikacord: registered command '${command.name}' id=${command.id} (lastBuiltInId=${lastId}, builtInCount=${builtInCommands.length})`);
    } catch { }

    // Fill optional args
    command.__bunny = {
        shouldHide: command.shouldHide
    };

    // Built-in commands use string "-1"; plugins sometimes pass numeric -1 (uwuify does),
    // which Discord 358.15 may reject when matching/executing built-in commands.
    command.applicationId = String(command.applicationId ?? "-1");
    command.type ??= ApplicationCommandType.CHAT;
    command.inputType = ApplicationCommandInputType.BUILT_IN;
    command.displayName ??= command.name;
    command.untranslatedName ??= command.name;
    command.displayDescription ??= command.description;
    command.untranslatedDescription ??= command.description;

    if (command.options) for (const opt of command.options) {
        opt.displayName ??= opt.name;
        opt.untranslatedName ??= opt.name;
        opt.displayDescription ??= opt.description;
        opt.untranslatedDescription ??= opt.description;
    }

    try {
        bootLog(`Pikacord: command '${command.name}' fields appId=${JSON.stringify(command.applicationId)} type=${command.type} inputType=${command.inputType} options=${JSON.stringify((command.options ?? []).map(o => ({ n: o.name, t: o.type, r: o.required })))}`);
    } catch { }

    instead("execute", command, (args, orig) => {
        let result: any;
        try {
            bootLog(`Pikacord: command '${command.name}' execute invoked, args=${args?.length}`);
        } catch { }
        try {
            result = orig.apply(command, args);
        } catch (err) {
            logger.error("Failed to execute command", err);
            bootLog(`Pikacord: command '${command.name}' threw:`, describeError(err));
            return;
        }

        Promise.resolve(result).then(ret => {
            if (ret && typeof ret === "object") {
                try {
                    sendCommandResult(args[1].channel.id, ret);
                } catch (err) {
                    logger.error("Failed to send command result", err);
                    bootLog(`Pikacord: command '${command.name}' failed to send its result:`, describeError(err));
                }
            }
        }).catch(err => {
            logger.error("Failed to execute command", err);
            bootLog(`Pikacord: command '${command.name}' failed:`, describeError(err));
        });
    });

    // Add it to the commands array
    commands.push(command);

    // Return command id so it can be unregistered
    return () => (commands = commands.filter(({ id }) => id !== command.id));
}
