package app.aether.core.exceptions

/**
 * Thrown when a local storage operation (e.g. directory migration) cannot run
 * because a download is currently writing into the local manga directory.
 */
class LocalStorageBusyException : IllegalStateException()
