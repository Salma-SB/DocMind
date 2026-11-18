"""Questions de test pour le RAG sur "Attention Is All You Need" (NIPS 2017).

Chaque question a une catégorie et la réponse attendue, pour vérifier
à la main ce que le RAG renvoie.
"""

QUERIES = [
    # --- Texte : questions générales ---
    {
        "category": "text",
        "question": "What is the Transformer and what makes it different from previous sequence models?",
        "expected": "An architecture based solely on attention mechanisms, dispensing with recurrence and convolutions entirely.",
    },
    {
        "category": "text",
        "question": "Who are the authors of the paper?",
        "expected": "Vaswani, Shazeer, Parmar, Uszkoreit, Jones, Gomez, Kaiser, Polosukhin.",
    },
    {
        "category": "text",
        "question": "How many layers do the encoder and the decoder have?",
        "expected": "N = 6 identical layers each.",
    },
    {
        "category": "text",
        "question": "What are the two sub-layers of each encoder layer?",
        "expected": "A multi-head self-attention mechanism and a position-wise fully connected feed-forward network, each with a residual connection and layer normalization.",
    },
    {
        "category": "text",
        "question": "Why is the dot product scaled by 1/sqrt(d_k) in scaled dot-product attention?",
        "expected": "For large d_k the dot products grow large and push the softmax into regions with extremely small gradients.",
    },
    {
        "category": "text",
        "question": "How does the decoder prevent positions from attending to subsequent positions?",
        "expected": "By masking (setting to -inf) the softmax inputs that correspond to illegal connections.",
    },
    {
        "category": "text",
        "question": "What are the three ways multi-head attention is used in the Transformer?",
        "expected": "Encoder-decoder attention, self-attention in the encoder, masked self-attention in the decoder.",
    },
    {
        "category": "text",
        "question": "Why does the model need positional encodings and which ones are used?",
        "expected": "There is no recurrence or convolution, so order must be injected; sine and cosine functions of different frequencies.",
    },

    # --- Chiffres et hyperparamètres ---
    {
        "category": "numbers",
        "question": "What optimizer and learning rate schedule were used for training?",
        "expected": "Adam with beta1=0.9, beta2=0.98, eps=1e-9; learning rate increased linearly for warmup_steps=4000 then decreased with the inverse square root of the step number.",
    },
    {
        "category": "numbers",
        "question": "How long did it take to train the base and the big models, and on what hardware?",
        "expected": "Base: 100,000 steps or 12 hours; big: 300,000 steps or 3.5 days; on 8 NVIDIA P100 GPUs.",
    },
    {
        "category": "numbers",
        "question": "What datasets and vocabulary sizes were used for training?",
        "expected": "WMT 2014 EN-DE (~4.5M sentence pairs, BPE ~37000 tokens) and WMT 2014 EN-FR (36M sentences, 32000 word-piece vocabulary).",
    },
    {
        "category": "numbers",
        "question": "Which regularization techniques were used?",
        "expected": "Residual dropout (P_drop = 0.1 for the base model) and label smoothing (epsilon_ls = 0.1).",
    },
    {
        "category": "numbers",
        "question": "What beam size and length penalty were used during inference?",
        "expected": "Beam size 4 and length penalty alpha = 0.6.",
    },

    # --- Tableaux ---
    {
        "category": "table",
        "question": "What BLEU scores does the big Transformer reach on English-German and English-French?",
        "expected": "28.4 on EN-DE and 41.0 on EN-FR (Table 2).",
    },
    {
        "category": "table",
        "question": "What is the training cost in FLOPs of the Transformer base and big models?",
        "expected": "Base: 3.3e18 FLOPs; big: 2.3e19 FLOPs (Table 2).",
    },
    {
        "category": "table",
        "question": "Compare the per-layer complexity of self-attention, recurrent and convolutional layers.",
        "expected": "Self-attention O(n^2 * d), recurrent O(n * d^2), convolutional O(k * n * d^2) (Table 1).",
    },
    {
        "category": "table",
        "question": "What is the maximum path length for self-attention compared to recurrent layers?",
        "expected": "O(1) for self-attention vs O(n) for recurrent layers (Table 1).",
    },
    {
        "category": "table",
        "question": "What happens to the BLEU score when using a single attention head instead of eight?",
        "expected": "Single-head attention is 0.9 BLEU worse than the best setting (Table 3, rows A).",
    },
    {
        "category": "table",
        "question": "Do learned positional embeddings perform better than sinusoidal ones?",
        "expected": "No, nearly identical results (Table 3, row E); sinusoidal was kept because it may extrapolate to longer sequences.",
    },
    {
        "category": "table",
        "question": "What are the hyperparameters of the Transformer base model (d_model, d_ff, heads)?",
        "expected": "d_model = 512, d_ff = 2048, h = 8, d_k = d_v = 64, N = 6 (Table 3).",
    },

    # --- Figures / images ---
    {
        "category": "image",
        "question": "Describe the architecture of the Transformer shown in Figure 1.",
        "expected": "Encoder stack (left) and decoder stack (right) with multi-head attention, add & norm, feed-forward, positional encoding, and a final linear + softmax.",
    },
    {
        "category": "image",
        "question": "What does Figure 2 show about scaled dot-product attention and multi-head attention?",
        "expected": "Left: MatMul(Q, K) -> Scale -> Mask (opt.) -> SoftMax -> MatMul with V. Right: h parallel attention layers whose outputs are concatenated and linearly projected.",
    },

    # --- Hors sujet : le RAG doit dire qu'il ne sait pas ---
    {
        "category": "out_of_scope",
        "question": "What is the BLEU score of GPT-4 on WMT 2014?",
        "expected": "Not in the document: the RAG should say it does not know.",
    },
    {
        "category": "out_of_scope",
        "question": "What is the capital of France?",
        "expected": "Not in the document: the RAG should say it does not know.",
    },
]
