FROM opensearchproject/opensearch:3.10.1@sha256:02358b2be62b268a404a54581184d027ac0dfa8f875be15fe4c4fa3f8884f464

# analysis-icu supplies nfkc_cf and Traditional-Simplified; Hiragana-Katakana for cjk_bigram_v2.
RUN /usr/share/opensearch/bin/opensearch-plugin install --batch analysis-icu \
 && /usr/share/opensearch/bin/opensearch-plugin list | grep -q '^analysis-icu'
