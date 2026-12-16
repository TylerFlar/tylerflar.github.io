// Batch front end for Tyler Flar's baboon-agmm Mixture. Input: the same
// grayscale, Gaussian-blurred bytes used in AGMM.cpp. Shadow detection off.
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <algorithm>
#include <cmath>
#include "include/Mixture.h"
#include "settings.h"

int main(int argc, char** argv) {
    if (argc != 3 && argc != 4) return 1;
    const int mixtures = argc == 4 ? atoi(argv[3]) : BM_numberOfGaussians;
    if (mixtures < 1 || mixtures > BM_numberOfGaussians) return 1;
    FILE* source = fopen(argv[1], "rb");
    FILE* dest = fopen(argv[2], "wb");
    if (!source || !dest) return 2;
    constexpr int size = 300 * 338;
    std::vector<unsigned char> frame(size), mask(size);
    if (fread(frame.data(), 1, size, source) != size) return 3;
    std::vector<Mixture> pixels;
    pixels.reserve(size);
    for (auto value : frame) {
        pixels.emplace_back(mixtures, BM_alpha, BM_beta_b, BM_beta_d, BM_beta_s, BM_beta_m);
        pixels.back().initializeMixture(value);
    }
    fwrite(mask.data(), 1, size, dest);
    while (fread(frame.data(), 1, size, source) == size) {
        #pragma omp parallel for
        for (int i = 0; i < size; ++i) {
            auto& model = pixels[i];
            model.updateMixture(frame[i]);
            mask[i] = model.isForegroundPixel() ? 255 : 0;
            model.updateEta(mask[i] ? 3 : 0, frame[i], false);
        }
        if (fwrite(mask.data(), 1, size, dest) != size) return 4;
    }
    fclose(source);
    fclose(dest);
}
