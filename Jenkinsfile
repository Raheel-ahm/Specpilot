pipeline {
    agent any
    triggers { githubPush() }
    parameters {
        booleanParam(name: 'CLEANUP_LAB', defaultValue: true, description: 'Remove disposable lab resources and MongoDB lab data after verification')
    }
    options {
        skipDefaultCheckout(true)
        disableConcurrentBuilds()
        timeout(time: 75, unit: 'MINUTES')
        skipStagesAfterUnstable()
    }
    stages {
        stage('Checkout') {
            steps {
                deleteDir()
                script {
                    def revision = checkout scm
                    echo "Repository: Raheel-ahm/Specpilot | Branch: ${revision.GIT_BRANCH} | Commit: ${revision.GIT_COMMIT}"
                }
                sh '''
                    set -eu
                    test -f frontend/package.json
                    test -f backend/package.json
                    test -f ai-service/requirements.txt
                    echo "Checkout successful"
                '''
            }
        }
        stage('Docker') {
            steps {
                sh 'docker version'
            }
        }
        stage('Kubernetes access') {
            steps {
                sh '''
                    set -eu
                    kubectl auth can-i create deployments -n specpilot
                    kubectl get secret dockerhub-secret -n specpilot -o name
                '''
            }
        }
        stage('Build frontend') {
            agent {
                docker {
                    image 'node:22-bookworm'
                    reuseNode true
                }
            }
            steps {
                dir('frontend') {
                    sh '''
                        set -eu
                        export HOME=/tmp
                        npm ci --no-audit --no-fund
                        npm run build
                        test -s dist/index.html
                    '''
                }
            }
        }
        stage('Build backend') {
            agent {
                docker {
                    image 'node:22-bookworm'
                    reuseNode true
                }
            }
            steps {
                dir('backend') {
                    sh '''
                        set -eu
                        export HOME=/tmp
                        npm ci --no-audit --no-fund
                        node --check src/server.js
                        find src -name '*.js' -type f -print0 | xargs -0 -n1 node --check
                    '''
                }
            }
        }
        stage('Build AI service') {
            agent {
                docker {
                    image 'python:3.11-bookworm'
                    reuseNode true
                }
            }
            steps {
                dir('ai-service') {
                    sh '''
                        set -eu
                        export HOME=/tmp PIP_NO_CACHE_DIR=1
                        python -m venv .venv
                        . .venv/bin/activate
                        python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
                        sed '/^opencv-python-headless/d' requirements.txt > .venv/lab-requirements.txt
                        python -m pip install -r .venv/lab-requirements.txt
                        python -m pip check
                        python -m compileall -q app
                    '''
                }
            }
        }
        stage('Frontend and backend unit tests') {
            agent {
                docker {
                    image 'node:22-bookworm'
                    reuseNode true
                }
            }
            steps {
                sh '''
                    set -eu
                    export HOME=/tmp
                    mkdir -p reports
                    result=0
                    (cd frontend && node --test --test-reporter=junit tests/unit/*.test.mjs) > reports/frontend.xml || result=1
                    (cd backend && node --test --test-reporter=junit tests/*.test.cjs) > reports/backend.xml || result=1
                    exit "$result"
                '''
            }
            post {
                always {
                    junit 'reports/frontend.xml,reports/backend.xml'
                }
            }
        }
        stage('AI unit tests') {
            agent {
                docker {
                    image 'python:3.11-bookworm'
                    reuseNode true
                }
            }
            steps {
                dir('ai-service') {
                    sh '''
                        set -eu
                        export HOME=/tmp
                        . .venv/bin/activate
                        python -m pip install pytest
                        python -m pytest test_consultation.py --junitxml=../reports/ai.xml
                    '''
                }
            }
            post {
                always {
                    junit 'reports/ai.xml'
                }
            }
        }
        stage('Build Docker images') {
            steps {
                sh '''
                    set -eu
                    docker build --build-arg RELEASE="$BUILD_NUMBER" -t "rahilahmad/specpilot:frontend-$BUILD_NUMBER" frontend
                    docker build --target lab -t "rahilahmad/specpilot:backend-$BUILD_NUMBER" backend
                    docker build -t "rahilahmad/specpilot:ai-service-$BUILD_NUMBER" ai-service
                '''
            }
        }
        stage('Push private images') {
            steps {
                withCredentials([usernamePassword(credentialsId: 'dockerhub-credentials',
                    usernameVariable: 'HUB_USER', passwordVariable: 'HUB_TOKEN')]) {
                    sh '''
                        set +x
                        set -eu
                        export DOCKER_CONFIG="$(mktemp -d)"
                        trap 'rm -f "$DOCKER_CONFIG/config.json"; rmdir "$DOCKER_CONFIG"' EXIT
                        echo "$HUB_TOKEN" | docker login --username "$HUB_USER" --password-stdin
                        unset HUB_TOKEN
                        for service in frontend backend ai-service; do
                            docker push "rahilahmad/specpilot:$service-$BUILD_NUMBER"
                        done
                    '''
                }
            }
        }
        stage('Selenium functional tests') {
            steps { sh 'bash devops/smoke.sh' }
            post { always { junit testResults: 'reports/selenium.xml', allowEmptyResults: true } }
        }
        stage('Minikube deployment') {
            steps { sh 'bash devops/deploy.sh' }
        }
        stage('Recovery and rolling update') {
            steps { sh 'bash devops/recovery.sh' }
        }
        stage('Prometheus, Grafana and Locust') {
            steps { sh 'bash devops/observe.sh' }
        }
        stage('Verification window') {
            steps {
                archiveArtifacts artifacts: 'reports/**'
                sleep time: 2, unit: 'MINUTES'
            }
        }
        stage('Lab cleanup') {
            when { expression { params.CLEANUP_LAB != false } }
            steps {
                sh '''
                    set -eu
                    test -f reports/deployment-started
                    kubectl -n specpilot delete hpa,deploy,svc,configmap -l lab=specpilot --timeout=180s
                    kubectl -n specpilot delete pvc,secret -l lab=specpilot --timeout=180s
                    for service in frontend backend ai-service; do
                        docker image rm "rahilahmad/specpilot:$service-$BUILD_NUMBER"
                    done
                    docker image rm "specpilot-ci-$BUILD_NUMBER-tools"
                '''
            }
        }
    }
    post {
        unsuccessful {
            archiveArtifacts artifacts: 'reports/**', allowEmptyArchive: true
            echo 'Lab retained for diagnosis. Check reports and clean up the labeled lab resources after inspection.'
        }
    }
}
