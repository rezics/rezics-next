// Allow the 50,000 source leaves plus a module and declaration for each Web and Auth message.
// The Web export recorder alone prepared 43,986 message files on top of 25,951 tracked files.
export const PREPARED_INPUT_MAX_FILES = 96 * 1024;
export const PREPARED_INPUT_MAX_BYTES = 1024 * 1024 * 1024;
