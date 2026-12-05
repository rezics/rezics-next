FROM opensearchproject/opensearch:3.10.1@sha256:02358b2be62b268a404a54581184d027ac0dfa8f875be15fe4c4fa3f8884f464 AS search-base

# analysis-icu supplies nfkc_cf and Traditional-Simplified; Hiragana-Katakana for cjk_bigram_v2.
RUN /usr/share/opensearch/bin/opensearch-plugin install --batch analysis-icu \
 && /usr/share/opensearch/bin/opensearch-plugin list | grep -q '^analysis-icu'

FROM search-base AS book-rank-build
COPY book-rank-receiver/src/ /tmp/book-rank-source/
COPY book-rank-receiver/plugin-descriptor.properties /tmp/book-rank-descriptor.properties
COPY book-rank-receiver/plugin-security.policy /tmp/book-rank-security.policy
RUN mkdir -p /tmp/book-rank-classes /tmp/book-rank-plugin \
 && /usr/share/opensearch/jdk/bin/javac --release 21 \
      -classpath '/usr/share/opensearch/lib/*' -d /tmp/book-rank-classes /tmp/book-rank-source/*.java \
 && /usr/share/opensearch/jdk/bin/jar --create --file /tmp/book-rank-plugin/book-rank-receiver.jar \
      -C /tmp/book-rank-classes . \
 && cp /tmp/book-rank-descriptor.properties /tmp/book-rank-plugin/plugin-descriptor.properties \
 && cp /tmp/book-rank-security.policy /tmp/book-rank-plugin/plugin-security.policy

FROM search-base
COPY --from=book-rank-build --chown=1000:1000 /tmp/book-rank-plugin/ /usr/share/opensearch/plugins/rezics-book-rank-receiver/
