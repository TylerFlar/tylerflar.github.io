---
title: "FPGA Signal Processing"
summary: "Our FPGA digit classifier went from 6,885 to 51 cycles per image. In simulation, all 21,200 values matched the Python reference."
image: /assets/images/projects/fpga-dsp/capture.png
hideCover: true
demo:
    id: "cordic"
    panels: [digits]
    style: true
    graphic: "A vector turns toward the horizontal axis. Each successively smaller rotation refines the angle estimate."
date: 2026-12-07
cv: project/fpga-dsp
category: class
topics: [Systems, Machine learning]
role: "Group projects for CSE 237C, a new group for each"
---

These are the four projects of CSE 237C (Validation and Testing of Embedded Systems), which I took in fall 2026. Each one takes a kernel written in C++ and turns it into hardware with Vitis HLS, the AMD tool that synthesizes C++ into a circuit for an FPGA, at a 10 ns clock. The first three are signal processing on a PYNQ-Z2, whose chip is a Zynq-7020. The last is a small neural network, built for the Zynq UltraScale+ of an AUP-ZU3. Every version is checked by a C testbench against golden outputs. For the first three, the cycle counts and resource numbers below are Vitis HLS's estimates from synthesis.

Each project starts from the course's starter code and asks a series of questions: change one thing, synthesize, and explain what happened to the latency and to the chip's resources (DSP slices, flip-flops, LUTs and block RAM).

## An FIR filter

The first project is a 128-tap FIR filter, a matched filter for a chirp. It takes one sample per call, shifts it into a register of the last 128 samples, and multiplies and adds them against the coefficients. Our group's repository is one commit, mine.

The starting version takes a new sample every 136 cycles, at a latency of 135, one pass of a loop that both shifts and accumulates. The versions after it tried one change each: narrower `ap_int` types for the coefficients and the sum, pipelining turned off (257 to 641 cycles), and the first tap moved out of the loop so the loop body has no branch. Splitting the shift and the accumulate into two loops, unrolling both fully and partitioning both arrays into registers took its latency to 30 cycles. Pipelining the whole function on top of that, with the narrow types, lets it take a new sample every clock cycle, at a latency of 27.

That costs area: 8,703 flip-flops and 4,248 LUTs, against the starting version's 610 and 305. Every version's testbench passes.

## A CORDIC

The second project, with a partner, converts Cartesian coordinates to polar with CORDIC, which turns a vector toward the x-axis by a fixed set of angles and adds up how far it turned. I wrote the floating-point version and three fixed-point ones, and my partner synthesized the lookup-table version, which is the course's starter code, built the demo on the PYNQ-Z2 board and turned in our report.

<!-- demo -->

- **Floating point.** 110 cycles at 10 rotations and 210 at 20, on 10 DSPs. By 12 rotations the radius is as accurate as a float allows (RMSE 6.5e-8, and 1.3e-7 from 14 on), and our report settled on 14.
- **Fixed point.** One `ap_fixed` type for every variable. At 16 bits the angle's RMSE is 5.29e-4, in 51 cycles on 3 DSPs. Our report works out how many integer bits each variable needs from the range it takes, though the code gives every variable 3.
- **Shift and add.** Multiplying by the rotation's constant becomes a shift, and only the final gain is multiplied. At 16 bits it takes 49 cycles on 1 DSP.

The diagram below is the block design of the demo overlay committed to the repo, built for a Zynq UltraScale+ board, drawn from my partner's Vivado hardware handoff file. In it the CORDIC is one accelerator behind a register port: the processor writes a point's x and y and reads back its radius and angle.

![Block diagram of the CORDIC demo's hardware: the Zynq UltraScale+ processor reaches the cordiccart2pol_0 accelerator through one AXI interconnect, writing x and y into its registers and reading r and theta back](/assets/images/projects/fpga-dsp/cordic-block-design.svg)

## A DFT

The third project, with the same partner, is the discrete Fourier transform, first on 32 points and then on 1,024. I wrote the 32-point versions and the 1,024-point ones up to the loop interchange, and my partner wrote the best 1,024-point design, the streaming version and the board demo.

![Latency of a 32-point DFT: 54,660 cycles with cos() and sin(), 16,484 with lookup tables, and 302 with the tables, the arrays split four ways and the loop pipelined](/assets/images/projects/fpga-dsp/diagram.png)

The 32-point version starts at 54,660 cycles, computing every cosine and sine. Reading them from lookup tables brings it to 16,484. Then the arrays are split into banks so several can be read at once, and the outer loop is pipelined. Split 4 ways, it takes 302 cycles on 160 of the chip's 220 DSPs. Splitting 8 ways and more is faster still, down to 203 cycles, but needs more DSPs than the chip has, so 4 is the fastest of these that fits. The unrolling experiments after it build on the 16-way split instead, the smallest that feeds a fully unrolled inner loop all 32 reads a cycle.

The 1,024-point version shows a different problem. With a lookup table it takes 6.29 million cycles, because each step of the inner loop adds to the same sum and has to wait for the step before it. Interchanging the two loops makes consecutive steps add to different sums, and it drops to 1.05 million, about six times faster.

The diagram below is the block design of the demo overlay committed to the repo, built for a Zynq UltraScale+ board, drawn from the Vivado hardware handoff file of my partner's streaming design. In it the processor starts the DFT through a control port, and two DMAs stream the real and imaginary samples in from memory and the results back out.

![Block diagram of the DFT demo's hardware: the Zynq UltraScale+ processor reaches the dft_0 accelerator and two AXI DMAs through a control interconnect; axi_dma_0 streams the imaginary parts into dft_0 and back, axi_dma_1 the real parts, and both DMAs reach memory through a second interconnect](/assets/images/projects/fpga-dsp/dft-block-design.svg)

## A binary neural network

The last project, with the same partner, is a binary neural network that classifies handwritten digits from MNIST. Its weights and activations are only -1 or 1, stored as single bits, so a multiply becomes an XNOR and a sum becomes a count of the bits that are set. Each neuron's output is 2 × popcount(XNOR(x, w)) − N, computed 16 bits at a time. The network takes the image's 784 pixels as bits through layers of 128, 64 and 10 neurons. The code is mine.

The network starts as a model in Python. I wrote the part that exports the testbench's data from it: it runs the first 100 test images through the model and writes a header with the packed weights, the images and every layer's output for them. The testbench checks each layer on its own, fed the previous layer's expected output, so a mismatch points at the layer that caused it. Then it runs the whole network on all 100 images. C simulation and C/RTL cosimulation both pass with 0 of 21,200 values different, and 89 of the 100 images classified right, the same as the Python model.

<!-- digits -->

Here the cycles come from C/RTL cosimulation, which runs the generated circuit on the 100 images, and the LUTs, flip-flops and block RAM from Vivado's synthesis of it.

| Step | Cycles an image | LUTs | Flip-flops | BRAM |
|---|---:|---:|---:|---:|
| Baseline | 6,885 | 2,705 | 3,205 | 11 |
| Pipelined, a neuron a cycle | 293 | 10,053 | 4,937 | 2 |
| Dataflow across the layers | 130 | 12,297 | 8,077 | 2 |
| Streaming input and output | 130 | 13,132 | 9,538 | 2 |
| Layer 1 unrolled 2 ways | 79 | 16,446 | 12,679 | 2 |
| Layer 1 unrolled 4 ways, layer 2 2 ways | 51 | 12,124 | 16,042 | 2 |

Pipelining with each neuron's weights reshaped into one wide word computes a whole neuron each cycle. Dataflow runs the three layers at once on consecutive images, so the slowest layer sets the pace. Streaming the images in and the scores out in long bursts didn't change the cycles. Unrolling only layer 1 made layer 2 the slowest, so the final design unrolls both, and it's now held to the 49 cycles it takes to read an image's 49 words. Splitting the weights into two ROM banks also made it smaller than the step before. Reshaping the buffers between the layers too gave wrong results in cosimulation, so it isn't in the final design.

The top function takes the images, a buffer for the scores and a count, so one call classifies a whole batch straight from memory, with no DMA. Implemented on the AUP-ZU3, the final design uses 11,266 LUTs (16% of the chip), 16,043 flip-flops and 1 block RAM, and meets timing at 100 MHz with 4.5 ns to spare.
