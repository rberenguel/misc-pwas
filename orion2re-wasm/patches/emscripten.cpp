#include "pch.h"

#include "startup/platform_services.h"
#include "game/file_io.h"

#include <emscripten/emscripten.h>

namespace startup {
    namespace {
        namespace fs = std::filesystem;

        bool Get_Context_(s_platform_context* context, std::string* error) {
            (void)error;
            *context = {};
            context->executable_directory = "/";
            context->home = "/user";
            context->user_directory = "/user";
            context->game_roots.push_back({"/game", "browser virtual filesystem"});
            return true;
        }

        e_picker_result Pick_Game_(const std::string& message, fs::path* selection, std::string* error) {
            (void)message;
            (void)selection;
            if (error != nullptr) {
                *error = "Original Master of Orion II 1.31 assets must be uploaded in the browser launcher before starting the game.";
            }
            return PICKER_ERROR;
        }

        bool Confirm_Unrecognized_Emscripten_(const std::string& message) {
            SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "emscripten: proceeding with unrecognized game assets: %s", message.c_str());
            return true;
        }
    } // namespace

    const s_platform_services* Native_Platform_Services() {
        static const s_platform_services services = {Get_Context_, Pick_Game_, Confirm_Unrecognized_Emscripten_};
        return &services;
    }
} // namespace startup

extern "C" {
    EMSCRIPTEN_KEEPALIVE void orion2re_sync_user_fs() {
        MAIN_THREAD_EM_ASM({
            if (typeof FS !== 'undefined' && typeof FS.syncfs === 'function') {
                FS.syncfs(false, function(err) {
                    if (err) {
                        console.error('[orion2re] IDBFS sync failed:', err);
                    }
                });
            }
        });
    }
}
